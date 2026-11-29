"""Read the services eligible for template quota propagation."""

from datetime import UTC, datetime
from hashlib import sha256

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.dal.service_periods_dal import cycle_due
from db.service_models import ServiceConnection, UserService


class QuotaImpactRow(BaseModel):
    user_id: int
    service_id: str
    confirmed_used_bytes: int | None


async def quota_impact(session: AsyncSession, plan_id: str) -> list[QuotaImpactRow]:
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
    now = datetime.now(UTC)
    result = []
    for service, connection in rows:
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


def impact_signature(rows: list[QuotaImpactRow], quota: int) -> str:
    # New traffic only invalidates a preview when it changes the displayed risk category.
    digest = sha256(str(quota).encode())
    for row in rows:
        state = (
            "unknown"
            if row.confirmed_used_bytes is None
            else str(row.confirmed_used_bytes >= quota)
        )
        digest.update(f"|{row.service_id}:{row.user_id}:{state}".encode())
    return digest.hexdigest()
