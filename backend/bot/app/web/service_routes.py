"""Core HTTP routes for administrator-managed independent services."""

import re
from datetime import UTC, datetime
from functools import partial

from aiohttp import web
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from bot.app.web.admin_api_impl.auth import _require_admin_user_id
from bot.app.web.admin_api_impl.common import _error, _ok
from bot.app.web.context import get_panel_service, get_session_factory, get_settings
from bot.app.web.request_parsing import parse_body_or_400
from bot.app.web.route_contracts import (
    ADMIN_SECURITY,
    BOOLEAN_SCHEMA,
    INTEGER_SCHEMA,
    USER_SECURITY,
    RouteContract,
    ok_envelope_for,
    ok_envelope_with,
    register_contract,
    schema_ref,
)
from bot.app.web.service_schemas import (
    DedicatedExitBody,
    DedicatedExitOut,
    PlanImpactBody,
    PlanImpactOut,
    ServiceActivationBody,
    ServiceCatalogPlanOut,
    ServiceChangeBody,
    ServiceOrderOut,
    ServicePlanBody,
    ServicePlanLifecycleBody,
    ServicePlanLifecycleOut,
    ServicePlanOut,
    ServicePlanUpdateBody,
    UserServiceOut,
)
from bot.app.web.webapp.common import _require_user_id
from bot.services.service_reconciliation import (
    ResetMeteringError,
    observe_reset_usage,
    reconcile_service_usage,
)
from db.dal import user_dal, user_services_dal
from db.dal.service_changes_dal import change_service
from db.dal.service_plan_impact import impact_signature, quota_impact
from db.dal.user_services_dal import ServiceConflict, activate_service, save_plan
from db.service_models import (
    ServiceOrder,
    ServicePlan,
    UserService,
)


def _register_contracts() -> None:
    register_contract(
        "admin_service_change_route",
        RouteContract(
            request_model=ServiceChangeBody,
            response_schema=ok_envelope_for(
                UserServiceOut,
                key="service",
                extra={"order": schema_ref(ServiceOrderOut), "duplicate": BOOLEAN_SCHEMA},
            ),
            models=(UserServiceOut, ServiceOrderOut),
            security=ADMIN_SECURITY,
        ),
    )
    for name, model, key, body, many, security in (
        ("service_catalog_route", ServiceCatalogPlanOut, "plans", None, True, USER_SECURITY),
        ("admin_service_plans_route", ServicePlanOut, "plans", None, True, ADMIN_SECURITY),
        (
            "admin_service_plan_create_route",
            ServicePlanOut,
            "plan",
            ServicePlanBody,
            False,
            ADMIN_SECURITY,
        ),
        (
            "admin_service_plan_update_route",
            ServicePlanOut,
            "plan",
            ServicePlanUpdateBody,
            False,
            ADMIN_SECURITY,
        ),
        (
            "admin_service_plan_lifecycle_route",
            ServicePlanLifecycleOut,
            "result",
            ServicePlanLifecycleBody,
            False,
            ADMIN_SECURITY,
        ),
        (
            "admin_service_plan_impact_route",
            PlanImpactOut,
            "impact",
            PlanImpactBody,
            False,
            ADMIN_SECURITY,
        ),
        ("admin_services_route", UserServiceOut, "services", None, True, ADMIN_SECURITY),
        ("user_services_route", UserServiceOut, "services", None, True, USER_SECURITY),
        ("user_service_route", UserServiceOut, "service", None, False, USER_SECURITY),
        ("admin_service_orders_route", ServiceOrderOut, "orders", None, True, ADMIN_SECURITY),
        ("admin_dedicated_exits_route", DedicatedExitOut, "exits", None, True, ADMIN_SECURITY),
        (
            "admin_dedicated_exit_create_route",
            DedicatedExitOut,
            "exit",
            DedicatedExitBody,
            False,
            ADMIN_SECURITY,
        ),
    ):
        register_contract(
            name,
            RouteContract(
                request_model=body,
                response_schema=ok_envelope_with(
                    {
                        "services": {"type": "array", "items": schema_ref(UserServiceOut)},
                        "total": INTEGER_SCHEMA,
                        "expiring_count": INTEGER_SCHEMA,
                    },
                    required=["services", "total"],
                )
                if name == "user_services_route"
                else ok_envelope_for(
                    model, key=key, many=many, extra={"total": INTEGER_SCHEMA} if many else None
                ),
                models=(model,),
                security=security,
                query_parameters=(
                    {
                        "name": "count_only",
                        "in": "query",
                        "schema": {"type": "boolean", "default": False},
                        "description": (
                            "为 true 时返回当前账号的套餐总数和未来七天内到期的"
                            "未撤销套餐数，服务列表为空。"
                        ),
                    },
                )
                if name == "user_services_route"
                else (
                    {
                        "name": "archived",
                        "in": "query",
                        "schema": {"type": "boolean", "default": False},
                    },
                    {
                        "name": "plan_id",
                        "in": "query",
                        "schema": {"type": "string"},
                        "description": "仅返回指定的套餐模板，归档范围由 archived 决定。",
                    },
                )
                if name == "admin_service_plans_route"
                else (),
            ),
        )
    register_contract(
        "admin_service_activate_route",
        RouteContract(
            request_model=ServiceActivationBody,
            response_schema=ok_envelope_for(
                UserServiceOut,
                key="service",
                extra={"order": schema_ref(ServiceOrderOut), "duplicate": BOOLEAN_SCHEMA},
            ),
            models=(UserServiceOut, ServiceOrderOut),
            security=ADMIN_SECURITY,
        ),
    )


def _pagination(request: web.Request) -> tuple[int, int]:
    try:
        limit = int(request.query.get("limit", "100"))
        offset = int(request.query.get("offset", "0"))
        if not 1 <= limit <= 200 or not 0 <= offset <= 1_000_000:
            raise ValueError
    except ValueError:
        raise web.HTTPBadRequest(
            text='{"ok":false,"error":"invalid_pagination"}', content_type="application/json"
        ) from None
    return limit, offset


def _query_user(request: web.Request) -> int | None:
    if "deleted" in request.query:
        if request.query["deleted"] == "true" and "user_id" not in request.query:
            return None
        raise web.HTTPBadRequest(
            text='{"ok":false,"error":"invalid_history_filter"}', content_type="application/json"
        )
    try:
        user_id = int(request.query["user_id"])
        if not -(2**53 - 1) <= user_id <= 2**53 - 1 or user_id == 0:
            raise ValueError
        return user_id
    except (KeyError, ValueError):
        raise web.HTTPBadRequest(
            text='{"ok":false,"error":"user_id_required"}', content_type="application/json"
        ) from None


async def _service_out(session: AsyncSession, service: UserService) -> UserServiceOut:
    connection, resource = await user_services_dal.get_service_resource(session, service.id)
    user = (
        await user_dal.get_user_by_id(session, service.user_id)
        if service.user_id is not None
        else None
    )
    return UserServiceOut.from_orm_service(
        service, connection, resource, banned=bool(user and user.is_banned)
    )


async def admin_service_plans_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    limit, offset = _pagination(request)
    async with get_session_factory(request)() as session:
        rows, total = await user_services_dal.list_plans(
            session,
            limit=limit,
            offset=offset,
            archived=request.query.get("archived") == "true",
            plan_id=request.query.get("plan_id"),
        )
        plans = [ServicePlanOut.from_orm_plan(row).model_dump(mode="json") for row in rows]
    return _ok({"plans": plans, "total": total})


async def admin_service_plan_create_route(request: web.Request) -> web.Response:
    actor = _require_admin_user_id(request)
    body = await parse_body_or_400(request, ServicePlanBody)
    try:
        async with get_session_factory(request)() as session:
            plan = await save_plan(session, terms=body.terms, enabled=body.enabled, actor_id=actor)
            result = ServicePlanOut.from_orm_plan(plan)
            await session.commit()
    except ServiceConflict as exc:
        return _error(exc.status, exc.code)
    return _ok({"plan": result.model_dump(mode="json")})


async def admin_service_plan_impact_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    body = await parse_body_or_400(request, PlanImpactBody)
    async with get_session_factory(request)() as session:
        plan_id = request.match_info["plan_id"]
        plan = await session.get(ServicePlan, plan_id)
        if plan is None:
            return _error(404, "plan_not_found")
        groups = [str(group) for group in body.squad_uuids] if body.squad_uuids else None
        rows = await quota_impact(
            session,
            plan_id,
            groups_only=groups if plan.terms.get("quota_bytes") == body.quota_bytes else None,
        )
    return _ok(
        {
            "impact": PlanImpactOut(
                services=rows, signature=impact_signature(rows, body.quota_bytes, groups)
            ).model_dump()
        }
    )


async def admin_service_plan_update_route(request: web.Request) -> web.Response:
    actor = _require_admin_user_id(request)
    body = await parse_body_or_400(request, ServicePlanUpdateBody)
    try:
        async with get_session_factory(request)() as session:
            plan = await save_plan(
                session,
                terms=body.terms,
                enabled=body.enabled,
                actor_id=actor,
                plan_id=request.match_info["plan_id"],
                expected_revision=body.expected_revision,
                quota_change_reason=body.quota_change_reason,
                expected_impact=body.impact_signature,
            )
            result = ServicePlanOut.from_orm_plan(plan)
            await session.commit()
    except ServiceConflict as exc:
        return _error(exc.status, exc.code)
    return _ok({"plan": result.model_dump(mode="json")})


async def admin_service_plan_lifecycle_route(request: web.Request) -> web.Response:
    actor = _require_admin_user_id(request)
    body = await parse_body_or_400(request, ServicePlanLifecycleBody)
    try:
        async with get_session_factory(request)() as session:
            await user_services_dal.change_plan_lifecycle(
                session,
                plan_id=request.match_info["plan_id"],
                action=body.action,
                expected_revision=body.expected_revision,
                actor_id=actor,
            )
            await session.commit()
    except ServiceConflict as exc:
        return _error(exc.status, exc.code)
    return _ok({"result": ServicePlanLifecycleOut(action=body.action).model_dump()})


async def admin_service_activate_route(request: web.Request) -> web.Response:
    actor = _require_admin_user_id(request)
    body = await parse_body_or_400(request, ServiceActivationBody)
    try:
        async with get_session_factory(request)() as session:
            service, order, duplicate = await activate_service(
                session, actor_id=actor, **body.model_dump()
            )
            result = await _service_out(session, service)
            order_result = ServiceOrderOut.from_orm_order(order)
            await session.commit()
    except ServiceConflict as exc:
        return _error(exc.status, exc.code)
    return _ok(
        {
            "service": result.model_dump(mode="json"),
            "order": order_result.model_dump(mode="json"),
            "duplicate": duplicate,
        }
    )


async def _list_services(request: web.Request, user_id: int | None, *, admin: bool) -> web.Response:
    limit, offset = _pagination(request)
    async with get_session_factory(request)() as session:
        user = await user_dal.get_user_by_id(session, user_id) if user_id is not None else None
        if user is None and (user_id is not None or not admin):
            return _error(404, "user_not_found")
        if not admin and user and user.is_banned:
            return _error(403, "account_banned")
        if not admin and user_id is not None and request.query.get("count_only") == "true":
            total, due = await user_services_dal.service_counts(session, user_id, datetime.now(UTC))
            return _ok({"services": [], "total": total, "expiring_count": due})
        rows, total = await user_services_dal.list_services(
            session,
            user_id=user_id,
            limit=limit,
            offset=offset,
            customer_view=not admin,
            connectable_only=not admin and request.query.get("connectable") == "true",
        )
        services = [
            UserServiceOut.from_orm_service(
                service, connection, resource, banned=bool(user and user.is_banned)
            ).model_dump(mode="json")
            for service, connection, resource in rows
        ]
    return _ok({"services": services, "total": total})


async def admin_service_change_route(request: web.Request) -> web.Response:
    actor = _require_admin_user_id(request)
    body = await parse_body_or_400(request, ServiceChangeBody)
    async with get_session_factory(request)() as session:
        try:
            panel = (
                get_panel_service(request)
                if body.change.action in {"reset_usage", "reconcile_usage"}
                and get_settings(request).PANEL_WRITE_MODE == "live"
                else None
            )
            if body.change.action == "reconcile_usage":
                service, order, duplicate = await reconcile_service_usage(
                    session,
                    service_id=request.match_info["service_id"],
                    actor_id=actor,
                    **body.model_dump(exclude={"change"}),
                    change=body.change,
                    panel=panel,
                )
            else:
                service, order, duplicate = await change_service(
                    session,
                    service_id=request.match_info["service_id"],
                    actor_id=actor,
                    **body.model_dump(exclude={"change"}),
                    change=body.change,
                    observe_reset=partial(observe_reset_usage, panel),
                )
            result = await _service_out(session, service)
            order_result = ServiceOrderOut.from_orm_order(order)
            await session.commit()
        except ResetMeteringError as exc:
            # Only the failed observation has been recorded. Keep it for reconciliation.
            await session.commit()
            return _error(exc.status, exc.code)
        except ServiceConflict as exc:
            return _error(exc.status, exc.code)
    return _ok(
        {
            "service": result.model_dump(mode="json"),
            "order": order_result.model_dump(mode="json"),
            "duplicate": duplicate,
        }
    )


async def admin_services_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    return await _list_services(request, _query_user(request), admin=True)


async def user_services_route(request: web.Request) -> web.Response:
    return await _list_services(request, _require_user_id(request), admin=False)


async def service_catalog_route(request: web.Request) -> web.Response:
    user_id = _require_user_id(request)
    limit, offset = _pagination(request)
    async with get_session_factory(request)() as session:
        user = await user_dal.get_user_by_id(session, user_id)
        if user is None or user.is_banned:
            return _error(403, "account_banned")
        rows, total = await user_services_dal.list_plans(
            session, limit=limit, offset=offset, enabled_only=True
        )
        plans = [ServiceCatalogPlanOut.from_orm_plan(row).model_dump(mode="json") for row in rows]
    return _ok({"plans": plans, "total": total})


async def user_service_route(request: web.Request) -> web.Response:
    user_id = _require_user_id(request)
    async with get_session_factory(request)() as session:
        user = await user_dal.get_user_by_id(session, user_id)
        if user is None or user.is_banned:
            return _error(403, "account_banned")
        service = await user_services_dal.get_service(
            session, request.match_info["service_id"], user_id=user_id
        )
        if service is None:
            return _error(404, "service_not_found")
        result = await _service_out(session, service)
    return _ok({"service": result.model_dump(mode="json")})


async def admin_service_orders_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    user_id = _query_user(request)
    limit, offset = _pagination(request)
    service_id = request.query.get("service_id")
    if service_id is not None and re.fullmatch(r"[0-9a-f]{32}", service_id) is None:
        return _error(400, "invalid_service_id")
    async with get_session_factory(request)() as session:
        rows, total = await user_services_dal.list_orders(
            session, user_id=user_id, limit=limit, offset=offset, service_id=service_id
        )
        orders = [ServiceOrderOut.from_orm_order(row).model_dump(mode="json") for row in rows]
    return _ok({"orders": orders, "total": total})


async def admin_dedicated_exits_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    limit, offset = _pagination(request)
    async with get_session_factory(request)() as session:
        rows, total = await user_services_dal.list_exits(session, limit=limit, offset=offset)
        hold_ids = {row.hold_order_id for row in rows if row.hold_order_id is not None}
        holds = (
            dict(
                (
                    await session.execute(
                        select(ServiceOrder.id, ServiceOrder.service_id).where(
                            ServiceOrder.id.in_(hold_ids)
                        )
                    )
                ).all()
            )
            if hold_ids
            else {}
        )
        exits = [
            DedicatedExitOut.from_orm_exit(
                row, hold_service_id=holds.get(row.hold_order_id)
            ).model_dump(mode="json")
            for row in rows
        ]
    return _ok({"exits": exits, "total": total})


async def admin_dedicated_exit_create_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    body = await parse_body_or_400(request, DedicatedExitBody)
    try:
        async with get_session_factory(request)() as session:
            resource = await user_services_dal.create_exit(
                session,
                label=body.label,
                ip_address=str(body.ip_address),
                resource_pool=body.resource_pool,
                squad_uuid=str(body.squad_uuid),
            )
            result = DedicatedExitOut.from_orm_exit(resource)
            await session.commit()
    except ServiceConflict as exc:
        return _error(exc.status, exc.code)
    except IntegrityError:
        return _error(409, "exit_already_exists")
    return _ok({"exit": result.model_dump(mode="json")})


def setup_service_admin_routes(app: web.Application) -> None:
    from bot.app.web.account_access_routes import setup_account_access_routes
    from bot.app.web.service_delivery_routes import setup_service_delivery_admin_routes

    setup_account_access_routes(app)
    setup_service_delivery_admin_routes(app)
    _register_contracts()
    app.router.add_get("/api/admin/service-plans", admin_service_plans_route)
    app.router.add_post("/api/admin/service-plans", admin_service_plan_create_route)
    app.router.add_put("/api/admin/service-plans/{plan_id}", admin_service_plan_update_route)
    app.router.add_post(
        "/api/admin/service-plans/{plan_id}/lifecycle", admin_service_plan_lifecycle_route
    )
    app.router.add_post(
        "/api/admin/service-plans/{plan_id}/quota-impact", admin_service_plan_impact_route
    )
    app.router.add_get("/api/admin/services", admin_services_route)
    app.router.add_post("/api/admin/services", admin_service_activate_route)
    app.router.add_post("/api/admin/services/{service_id}/changes", admin_service_change_route)
    app.router.add_get("/api/admin/service-orders", admin_service_orders_route)
    app.router.add_get("/api/admin/dedicated-exits", admin_dedicated_exits_route)
    app.router.add_post("/api/admin/dedicated-exits", admin_dedicated_exit_create_route)


def setup_service_user_routes(app: web.Application) -> None:
    from bot.app.web.service_delivery_routes import setup_service_delivery_user_routes

    setup_service_delivery_user_routes(app)
    _register_contracts()
    app.router.add_get("/api/service-catalog", service_catalog_route)
    app.router.add_get("/api/services", user_services_route)
    app.router.add_get("/api/services/{service_id}", user_service_route)
