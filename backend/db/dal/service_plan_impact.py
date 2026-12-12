"""Read the services eligible for template quota or group propagation."""

from datetime import UTC, datetime
from hashlib import sha256

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config.service_plans import ServicePlanTerms
from db.dal.service_periods_dal import cycle_due
from db.service_models import ServiceConnection, UserService


class QuotaImpactRow(BaseModel):
    user_id: int
    service_id: str
    confirmed_used_bytes: int | None


async def _subscribers(
    session: AsyncSession, plan_id: str
) -> list[tuple[UserService, ServiceConnection]]:
    rows = await session.execute(
        select(UserService, ServiceConnection)
        .join(ServiceConnection, ServiceConnection.service_id == UserService.id)
        .where(
            UserService.plan_id == plan_id,
            UserService.user_id.is_not(None),
            UserService.desired_status != "cancelled",
            ServiceConnection.state != "revoked",
        )
        .order_by(UserService.id)
    )
    return list(rows.tuples())


def _old_groups(service: UserService, target: list[str]) -> list[str] | None:
    terms = ServicePlanTerms.model_validate(service.terms)
    old = sorted(str(group) for group in terms.squad_uuids)
    return old if terms.resource_type == "shared" and old != sorted(target) else None


async def propagate_groups(session: AsyncSession, plan_id: str, target: list[str]) -> None:
    # The plan editor holds exclusive coordination against activation and panel writes.
    for service, connection in await _subscribers(session, plan_id):
        old = _old_groups(service, target)
        if old is None:
            continue
        service.terms = {**service.terms, "squad_uuids": target}
        service.revision += 1
        if connection.panel_user_uuid is not None or connection.state == "error":
            sources = connection.pending_squad_sources or []
            if old not in sources:
                connection.pending_squad_sources = [*sources, old]
            connection.sync_pending = True


async def quota_impact(
    session: AsyncSession, plan_id: str, *, groups_only: list[str] | None = None
) -> list[QuotaImpactRow]:
    rows = await _subscribers(session, plan_id)
    now = datetime.now(UTC)
    result = []
    for service, connection in rows:
        if groups_only is not None and _old_groups(service, groups_only) is None:
            continue
        assert service.user_id is not None
        confirmed = (
            service.last_usage_sync_at is not None
            and not connection.usage_error
            and connection.cycle_cutover_bytes is None
            and not cycle_due(service, now)
        )
        result.append(
            QuotaImpactRow(
                user_id=service.user_id,
                service_id=service.id,
                confirmed_used_bytes=service.used_bytes if confirmed else None,
            )
        )
    return result


def impact_signature(
    rows: list[QuotaImpactRow], quota: int, groups: list[str] | None = None
) -> str:
    # New traffic only invalidates a preview when it changes the displayed risk category.
    digest = sha256(str(quota).encode())
    if groups is not None:
        digest.update(("|groups=" + ",".join(sorted(groups))).encode())
    for row in rows:
        state = (
            "unknown"
            if row.confirmed_used_bytes is None
            else str(row.confirmed_used_bytes >= quota)
        )
        digest.update(f"|{row.service_id}:{row.user_id}:{state}".encode())
    return digest.hexdigest()
