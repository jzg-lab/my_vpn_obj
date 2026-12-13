"""Administrator exit notes and configured service scope, independent of routing."""

from datetime import UTC, datetime
from ipaddress import ip_address
from typing import Literal
from uuid import UUID

from aiohttp import web
from pydantic import ConfigDict, Field, field_validator
from sqlalchemy import select

from bot.app.web.admin_api_impl.auth import _require_admin_user_id
from bot.app.web.admin_api_impl.common import _error, _ok
from bot.app.web.context import get_panel_service, get_session_factory
from bot.app.web.http_contracts import HttpBodyModel, HttpResponseModel
from bot.app.web.request_parsing import parse_body_or_400
from bot.app.web.route_contracts import (
    ADMIN_SECURITY,
    RouteContract,
    ok_envelope_for,
    register_contract,
)
from bot.services.resource_preview_panel import read_preview_inventory
from config.service_periods import as_utc
from config.service_plans import ServicePlanTerms
from db.models import User
from db.node_metadata_models import LineExitNote
from db.service_models import DedicatedExit, ServiceConnection, ServicePlan, UserService


class LineExitNoteBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    host_id: UUID
    ip_address: str | None = Field(max_length=45)
    network: Literal["unknown", "residential", "datacenter"]
    usage: Literal["unknown", "personal", "shared"]

    @field_validator("ip_address")
    @classmethod
    def canonical_ip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if "%" in value:
            raise ValueError("scoped_address")
        return str(ip_address(value))


class LineExitNoteOut(HttpResponseModel):
    host_id: str
    ip_address: str | None
    network: str
    usage: str
    updated_at: datetime

    @classmethod
    def from_orm_note(cls, note: LineExitNote) -> "LineExitNoteOut":
        return cls(
            host_id=note.host_id,
            ip_address=note.ip_address,
            network=note.network,
            usage=note.usage,
            updated_at=as_utc(note.updated_at),
        )


class LineExitSavedOut(HttpResponseModel):
    note: LineExitNoteOut | None


class LinkedPlanOut(HttpResponseModel):
    id: str
    name: str
    group_ids: list[str]
    archived: bool
    enabled: bool
    dedicated: bool


class LineExitServiceOut(HttpResponseModel):
    plan_id: str
    service_id: str
    name: str
    expires_at: datetime
    customer_id: int
    customer_name: str
    group_ids: list[str]


class LineExitInventoryOut(HttpResponseModel):
    service_id: str | None
    group_id: str
    ip_address: str
    verified: bool


class LineExitsOut(HttpResponseModel):
    plans: list[LinkedPlanOut]
    notes: list[LineExitNoteOut]
    services: list[LineExitServiceOut]
    dedicated: list[LineExitInventoryOut]


async def admin_console_line_exits_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    async with get_session_factory(request)() as session:
        plans = []
        for plan in await session.scalars(
            select(ServicePlan).order_by(ServicePlan.created_at.desc(), ServicePlan.id)
        ):
            terms = ServicePlanTerms.model_validate(plan.terms)
            plans.append(
                LinkedPlanOut(
                    id=plan.id,
                    name=terms.name,
                    group_ids=[str(group) for group in terms.squad_uuids],
                    archived=plan.archived,
                    enabled=plan.enabled,
                    dedicated=terms.resource_type == "dedicated",
                )
            )
        notes = [
            LineExitNoteOut.from_orm_note(row)
            for row in await session.scalars(select(LineExitNote))
        ]
        inventory = await session.scalars(select(DedicatedExit))
        dedicated = [
            LineExitInventoryOut(
                service_id=row.service_id,
                group_id=row.squad_uuid.lower(),
                ip_address=row.ip_address,
                verified=row.verified_at is not None,
            )
            for row in inventory
        ]
        # One record per service, even if several groups include the same line.
        query = (
            select(
                UserService.id,
                UserService.plan_id,
                UserService.terms,
                UserService.expires_at,
                User.user_id,
                User.username,
                User.first_name,
                User.email,
                User.minishop_id,
                DedicatedExit.squad_uuid,
            )
            .select_from(UserService)
            .join(User, User.user_id == UserService.user_id)
            .outerjoin(ServiceConnection, ServiceConnection.service_id == UserService.id)
            .outerjoin(DedicatedExit, DedicatedExit.service_id == UserService.id)
            .where(
                UserService.desired_status != "cancelled",
                ServiceConnection.state.is_distinct_from("revoked"),
            )
            .order_by(User.user_id, UserService.id)
        )
        services = []
        for row in await session.execute(query):
            sid, plan_id, raw, expires, uid, username, first, email, account, squad = row
            terms = ServicePlanTerms.model_validate(raw)
            groups = [str(group) for group in terms.squad_uuids]
            if terms.resource_type == "dedicated":
                groups = [squad.lower()] if squad else []
            services.append(
                LineExitServiceOut(
                    plan_id=plan_id,
                    service_id=sid,
                    name=terms.name,
                    expires_at=as_utc(expires),
                    customer_id=uid,
                    customer_name=username or email or first or account or str(uid),
                    group_ids=groups,
                )
            )
        result = LineExitsOut(plans=plans, notes=notes, services=services, dedicated=dedicated)
    response = _ok(result.model_dump(mode="json"))
    response.headers["Cache-Control"] = "private, no-store"
    return response


async def admin_console_line_exit_note_route(request: web.Request) -> web.Response:
    _require_admin_user_id(request)
    body = await parse_body_or_400(
        request,
        LineExitNoteBody,
        validation_error_response_factory=lambda _: _error(400, "invalid_line_exit_note"),
    )
    hosts = (await read_preview_inventory(get_panel_service(request))).hosts
    if hosts.source.availability != "available":
        return _error(503, "hosts_unavailable")
    if not any(host.uuid == body.host_id for host in hosts.rows):
        return _error(404, "host_not_found")
    host_id = str(body.host_id)
    result = LineExitSavedOut(note=None)
    async with get_session_factory(request)() as session:
        row = await session.get(LineExitNote, host_id)
        if body.ip_address is None and body.network == body.usage == "unknown":
            if row is not None:
                await session.delete(row)
        else:
            if row is None:
                row = LineExitNote(host_id=host_id)
                session.add(row)
            row.ip_address = body.ip_address
            row.network = body.network
            row.usage = body.usage
            row.updated_at = datetime.now(UTC)
            result.note = LineExitNoteOut.from_orm_note(row)
        await session.commit()
    response = _ok(result.model_dump(mode="json"))
    response.headers["Cache-Control"] = "private, no-store"
    return response


def setup_line_exits(app: web.Application) -> None:
    register_contract(
        admin_console_line_exits_route.__name__,
        RouteContract(
            response_schema=ok_envelope_for(LineExitsOut),
            models=(LineExitsOut,),
            security=ADMIN_SECURITY,
        ),
    )
    register_contract(
        admin_console_line_exit_note_route.__name__,
        RouteContract(
            request_model=LineExitNoteBody,
            response_schema=ok_envelope_for(LineExitSavedOut),
            models=(LineExitNoteBody, LineExitSavedOut),
            security=ADMIN_SECURITY,
        ),
    )
    app.router.add_get("/api/admin/console/line-exits", admin_console_line_exits_route)
    app.router.add_put("/api/admin/console/line-exits", admin_console_line_exit_note_route)
