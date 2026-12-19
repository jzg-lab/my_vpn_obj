"""Transactional plan editing and manual activation; panel delivery is separate work."""

from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import uuid4

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement
from sqlalchemy.sql.selectable import Subquery

from config.service_changes import ServiceChange
from config.service_periods import as_utc, monthly_period
from config.service_plans import ServicePlanTerms
from db.dal.admin_console_services_dal import business_status, service_query
from db.dal.resource_operations_dal import (
    coordinate_resources,
    protect_group_references,
    require_resource_authorization,
)
from db.service_models import (
    DedicatedExit,
    ServiceConnection,
    ServiceOrder,
    ServicePlan,
    ServicePlanQuotaChange,
    UserService,
)


class ServiceConflict(ValueError):
    code: str
    status: int

    def __init__(self, code: str, status: int = 409) -> None:
        super().__init__(code)
        self.code = code
        self.status = status


async def save_plan(
    session: AsyncSession,
    *,
    terms: ServicePlanTerms,
    enabled: bool,
    actor_id: int,
    plan_id: str | None = None,
    expected_revision: int | None = None,
    quota_change_reason: str | None = None,
    expected_impact: str | None = None,
) -> ServicePlan:
    if terms.resource_type == "shared" and not terms.squad_uuids:
        raise ServiceConflict("shared_plan_requires_squads_only", 400)
    groups = [str(group_id) for group_id in terms.squad_uuids]
    if plan_id is not None and groups:
        # Inspect before locking. A concurrent edit invalidates expected_revision below.
        previous = await session.scalar(
            select(ServicePlan.terms).where(
                ServicePlan.id == plan_id, ServicePlan.revision == expected_revision
            )
        )
        if previous is not None and set(groups) != {
            str(group) for group in ServicePlanTerms.model_validate(previous).squad_uuids
        }:
            await coordinate_resources(session, exclusive=True)
    await protect_group_references(session, groups)
    now = datetime.now(UTC)
    if plan_id is None:
        plan = ServicePlan(id=uuid4().hex, revision=1, created_at=now)
        session.add(plan)
    else:
        found = await session.scalar(
            select(ServicePlan)
            .where(ServicePlan.id == plan_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if found is None:
            raise ServiceConflict("plan_not_found", 404)
        plan = found
        if expected_revision != plan.revision:
            raise ServiceConflict("plan_revision_changed")
        if plan.archived:
            raise ServiceConflict("plan_archived")
        quota_changed = plan.terms.get("quota_bytes") != terms.quota_bytes
        if quota_changed and (not quota_change_reason or not quota_change_reason.strip()):
            raise ServiceConflict("quota_change_reason_required", 400)
        groups_changed = terms.resource_type == "shared" and set(groups) != {
            str(group) for group in ServicePlanTerms.model_validate(plan.terms).squad_uuids
        }
        if groups_changed or (quota_changed and expected_impact is not None):
            from db.dal.service_plan_impact import impact_signature, quota_impact

            rows = await quota_impact(
                session, plan.id, groups_only=None if quota_changed else groups
            )
            target = groups if groups_changed else None
            if impact_signature(rows, terms.quota_bytes, target) != expected_impact:
                raise ServiceConflict("quota_impact_changed")
        if groups_changed:
            from db.dal.service_plan_impact import propagate_groups

            await require_resource_authorization(session)
            await propagate_groups(session, plan.id, groups)
        plan.revision += 1
        if quota_changed:
            session.add(
                ServicePlanQuotaChange(
                    plan_id=plan.id,
                    revision=plan.revision,
                    quota_bytes=terms.quota_bytes,
                    reason=(quota_change_reason or "").strip(),
                    actor_id=actor_id,
                    created_at=now,
                )
            )
    plan.terms = terms.model_dump(mode="json")
    plan.enabled = enabled
    plan.updated_by = actor_id
    plan.updated_at = now
    await session.flush()
    return plan


def ranked_customer_services(
    user_id: int, now: datetime, *, connectable_only: bool = False, for_activation: bool = False
) -> Subquery:
    # Legacy accounts can own several subscriptions. Prefer a usable one, then the latest expiry.
    status = business_status(now)
    priority = case(
        (status == "active", 0),
        (status.in_(("pending", "exhausted")), 1),
        (status == "paused", 2),
        (status == "expired", 3),
        else_=4,
    )
    query = service_query().where(UserService.user_id == user_id, _occupies_plan_slot())
    if not for_activation:
        query = query.where(ServiceConnection.delete_requested_at.is_(None))
    if connectable_only:
        query = query.where(status == "active", ServiceConnection.sync_pending.is_(False))
    return query.with_only_columns(
        UserService.id,
        UserService.plan_id,
        func.row_number()
        .over(
            partition_by=UserService.plan_id,
            order_by=(
                priority,
                UserService.expires_at.desc(),
                UserService.created_at.desc(),
                UserService.id,
            ),
        )
        .label("position"),
    ).subquery()


def _occupies_plan_slot() -> ColumnElement[bool]:
    return ~(
        (UserService.desired_status == "cancelled")
        & UserService.id.in_(
            select(ServiceConnection.service_id).where(ServiceConnection.state == "revoked")
        )
    )


async def current_plan_service(
    session: AsyncSession, user_id: int, plan_id: str, now: datetime
) -> UserService | None:
    ranked = ranked_customer_services(user_id, now, for_activation=True)
    return await session.scalar(
        select(UserService)
        .join(ranked, ranked.c.id == UserService.id)
        .where(ranked.c.plan_id == plan_id, ranked.c.position == 1)
    )


async def activate_service(
    session: AsyncSession,
    *,
    user_id: int,
    actor_id: int,
    plan_id: str,
    expected_revision: int,
    idempotency_key: str,
    exit_id: str | None = None,
    renew_service_id: str | None = None,
    now: datetime | None = None,
) -> tuple[UserService, ServiceOrder, bool]:
    now = as_utc(now or datetime.now(UTC))
    from .user_dal import lock_user_by_id

    await coordinate_resources(session)
    # Serialize activation/replays with bans and account merges on the same owner row.
    user = await lock_user_by_id(session, user_id)
    if user is None:
        raise ServiceConflict("user_not_found", 404)
    if user.is_banned:
        raise ServiceConflict("account_banned", 403)
    command: dict[str, object] = {
        "plan_id": plan_id,
        "expected_revision": expected_revision,
        "exit_id": exit_id,
    }
    if renew_service_id is not None:
        command["renew_service_id"] = renew_service_id
    previous = await session.scalar(
        select(ServiceOrder).where(
            ServiceOrder.request_owner_id == user_id,
            ServiceOrder.idempotency_key == idempotency_key,
        )
    )
    if previous is not None:
        if previous.kind not in {"activate", "renew"} or previous.request != command:
            raise ServiceConflict("idempotency_conflict")
        service = await session.get(UserService, previous.service_id)
        if service is None or service.user_id != user_id:
            raise ServiceConflict("idempotency_owner_changed")
        return service, previous, True
    plan = await session.scalar(
        select(ServicePlan).where(ServicePlan.id == plan_id).with_for_update()
    )
    if plan is None:
        raise ServiceConflict("plan_not_found", 404)
    if plan.archived:
        raise ServiceConflict("plan_archived")
    terms = ServicePlanTerms.model_validate(plan.terms)
    matches = select(UserService).where(
        UserService.user_id == user_id,
        UserService.plan_id == plan_id,
        # Only a confirmed revocation releases the slot. Pending revocation still blocks opening.
        _occupies_plan_slot(),
    )
    if renew_service_id is not None:
        matches = matches.where(UserService.id == renew_service_id)
    existing = list(
        await session.scalars(
            matches.limit(2).with_for_update().execution_options(populate_existing=True)
        )
    )
    if not plan.enabled and not existing:
        raise ServiceConflict("plan_disabled")
    if plan.revision != expected_revision:
        raise ServiceConflict("plan_revision_changed")
    if len(existing) > 1:
        raise ServiceConflict("renewal_target_required")
    if renew_service_id is not None and not existing:
        raise ServiceConflict("service_not_found", 404)
    if existing:
        from .service_changes_dal import apply_locked_change

        service = existing[0]
        if exit_id is not None:
            bound = await session.scalar(
                select(DedicatedExit.id).where(DedicatedExit.service_id == service.id)
            )
            if bound != exit_id:
                raise ServiceConflict("exit_unavailable")
        change = ServiceChange(
            action="renew", days=terms.validity_days, price=terms.price, currency=terms.currency
        )
        return await apply_locked_change(
            session,
            service=service,
            user=user,
            command=command,
            actor_id=actor_id,
            expected_revision=service.revision,
            idempotency_key=idempotency_key,
            change=change,
            now=now,
        )
    await require_resource_authorization(session)
    resource: DedicatedExit | None = None
    if terms.resource_type == "dedicated":
        if exit_id is None:
            raise ServiceConflict("dedicated_exit_required", 400)
        resource = await session.scalar(
            select(DedicatedExit)
            .where(DedicatedExit.id == exit_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        if resource is None:
            raise ServiceConflict("exit_not_found", 404)
        if (
            not resource.enabled
            or resource.service_id is not None
            or resource.hold_order_id is not None
            or resource.resource_pool != terms.resource_pool
        ):
            raise ServiceConflict("exit_unavailable")
    elif exit_id is not None:
        raise ServiceConflict("shared_plan_cannot_bind_exit", 400)
    period = monthly_period(now, now) if terms.traffic_rule == "monthly" else None
    service = UserService(
        id=uuid4().hex,
        user_id=user_id,
        plan_id=plan.id,
        plan_revision=plan.revision,
        quota_revision=plan.revision,
        terms=terms.model_dump(mode="json"),
        quota_bytes=terms.quota_bytes,
        used_bytes=0,
        starts_at=now,
        expires_at=now + timedelta(days=terms.validity_days),
        cycle_started_at=period[0] if period else None,
        cycle_ends_at=period[1] if period else None,
        desired_status="active",
        created_at=now,
    )
    session.add(service)
    await session.flush()
    if resource is not None:
        resource.service_id = service.id
        resource.revision += 1
    session.add(
        ServiceConnection(service_id=service.id, username=f"svc_{service.id}", state="pending")
    )
    order = ServiceOrder(
        id=uuid4().hex,
        user_id=user_id,
        request_owner_id=user_id,
        service_id=service.id,
        actor_id=actor_id,
        kind="activate",
        idempotency_key=idempotency_key,
        request=command,
        snapshot={
            "terms": terms.model_dump(mode="json"),
            "plan_id": plan.id,
            "plan_revision": plan.revision,
            "starts_at": service.starts_at.isoformat(),
            "expires_at": service.expires_at.isoformat(),
            "exit_id": exit_id,
            "fulfillment": "manual",
            "automatic_delivery": True,
        },
        created_at=now,
    )
    session.add(order)
    from .service_operations_dal import enqueue_execution

    await enqueue_execution(session, service, "prepare", order=order, source="administrator")
    await session.flush()
    return service, order, False


async def change_plan_lifecycle(
    session: AsyncSession,
    *,
    plan_id: str,
    action: Literal["archive", "restore", "delete"],
    expected_revision: int,
    actor_id: int,
) -> None:
    await coordinate_resources(session)
    plan = await session.scalar(
        select(ServicePlan).where(ServicePlan.id == plan_id).with_for_update()
    )
    if plan is None:
        raise ServiceConflict("plan_not_found", 404)
    if plan.revision != expected_revision:
        raise ServiceConflict("plan_revision_changed")
    if action == "delete":
        if await session.scalar(
            select(UserService.id).where(UserService.plan_id == plan_id).limit(1)
        ) or await session.scalar(
            select(ServicePlanQuotaChange.revision)
            .where(ServicePlanQuotaChange.plan_id == plan_id)
            .limit(1)
        ):
            raise ServiceConflict("plan_has_history")
        await session.delete(plan)
    elif plan.archived != (action == "archive"):
        plan.archived = action == "archive"
        plan.enabled = False
        plan.revision += 1
        plan.updated_at = datetime.now(UTC)
        plan.updated_by = actor_id
    await session.flush()


async def list_plans(
    session: AsyncSession,
    *,
    limit: int,
    offset: int,
    enabled_only: bool = False,
    archived: bool = False,
    plan_id: str | None = None,
) -> tuple[list[ServicePlan], int]:
    filters = [ServicePlan.archived.is_(archived)]
    if plan_id:
        filters.append(ServicePlan.id == plan_id)
    if enabled_only:
        filters.append(ServicePlan.enabled.is_(True))
    total = int(
        await session.scalar(select(func.count()).select_from(ServicePlan).where(*filters)) or 0
    )
    rows = await session.scalars(
        select(ServicePlan)
        .where(*filters)
        .order_by(ServicePlan.created_at.desc(), ServicePlan.id)
        .limit(limit)
        .offset(offset)
    )
    return list(rows), total


async def service_counts(session: AsyncSession, user_id: int, now: datetime) -> tuple[int, int]:
    ranked = ranked_customer_services(user_id, now)
    expiring = func.count().filter(
        UserService.expires_at > now,
        UserService.expires_at <= now + timedelta(days=7),
        UserService.desired_status != "cancelled",
    )
    total, due = (
        await session.execute(
            select(func.count(), expiring)
            .select_from(UserService)
            .join(ranked, ranked.c.id == UserService.id)
            .where(ranked.c.position == 1)
        )
    ).one()
    return total, due


async def list_services(
    session: AsyncSession,
    *,
    user_id: int | None,
    limit: int,
    offset: int,
    customer_view: bool = False,
    connectable_only: bool = False,
) -> tuple[list[tuple[UserService, ServiceConnection | None, DedicatedExit | None]], int]:
    filters = [UserService.user_id == user_id]
    if customer_view and user_id is not None:
        now = datetime.now(UTC)
        ranked = ranked_customer_services(user_id, now, connectable_only=connectable_only)
        filters.append(UserService.id.in_(select(ranked.c.id).where(ranked.c.position == 1)))
    total = int(
        await session.scalar(select(func.count()).select_from(UserService).where(*filters)) or 0
    )
    if limit == 0:
        return [], total
    rows = await session.execute(
        select(UserService, ServiceConnection, DedicatedExit)
        .outerjoin(ServiceConnection, ServiceConnection.service_id == UserService.id)
        .outerjoin(DedicatedExit, DedicatedExit.service_id == UserService.id)
        .where(*filters)
        .order_by(UserService.created_at.desc(), UserService.id)
        .limit(limit)
        .offset(offset)
    )
    return [(service, connection, resource) for service, connection, resource in rows], total


async def get_service(
    session: AsyncSession, service_id: str, *, user_id: int
) -> UserService | None:
    return await session.scalar(
        select(UserService)
        .outerjoin(ServiceConnection, ServiceConnection.service_id == UserService.id)
        .where(
            UserService.id == service_id,
            UserService.user_id == user_id,
            _occupies_plan_slot(),
            ServiceConnection.delete_requested_at.is_(None),
        )
    )


async def get_service_resource(
    session: AsyncSession, service_id: str
) -> tuple[ServiceConnection | None, DedicatedExit | None]:
    connection = await session.get(ServiceConnection, service_id)
    resource = await session.scalar(
        select(DedicatedExit).where(DedicatedExit.service_id == service_id)
    )
    return connection, resource


async def list_orders(
    session: AsyncSession,
    *,
    user_id: int | None,
    limit: int,
    offset: int,
    service_id: str | None = None,
) -> tuple[list[ServiceOrder], int]:
    filters = [ServiceOrder.user_id == user_id]
    if service_id is not None:
        filters.append(ServiceOrder.service_id == service_id)
    total = int(
        await session.scalar(select(func.count()).select_from(ServiceOrder).where(*filters)) or 0
    )
    rows = await session.scalars(
        select(ServiceOrder)
        .where(*filters)
        .order_by(ServiceOrder.created_at.desc(), ServiceOrder.id)
        .limit(limit)
        .offset(offset)
    )
    return list(rows), total


async def list_exits(
    session: AsyncSession, *, limit: int, offset: int
) -> tuple[list[DedicatedExit], int]:
    total = int(await session.scalar(select(func.count()).select_from(DedicatedExit)) or 0)
    rows = await session.scalars(
        select(DedicatedExit)
        .order_by(DedicatedExit.created_at, DedicatedExit.id)
        .limit(limit)
        .offset(offset)
    )
    return list(rows), total


async def create_exit(
    session: AsyncSession, *, label: str, ip_address: str, resource_pool: str, squad_uuid: str
) -> DedicatedExit:
    await protect_group_references(session, [squad_uuid])
    resource = DedicatedExit(
        id=uuid4().hex,
        label=label,
        ip_address=ip_address,
        resource_pool=resource_pool,
        squad_uuid=squad_uuid,
        enabled=True,
        created_at=datetime.now(UTC),
    )
    session.add(resource)
    await session.flush()
    return resource
