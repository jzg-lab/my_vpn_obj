"""Read seven UTC dates of Panel history for the customer comparison, outside billing."""

import asyncio
import logging
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import or_, select, update
from sqlalchemy.orm import sessionmaker

from bot.services.panel_api_service import PanelApiService
from db.service_models import ServiceConnection, UserService

logger = logging.getLogger(__name__)


def weekly_total(payload: object, end: date) -> int | None:
    dates = [(end - timedelta(days=offset)).isoformat() for offset in reversed(range(7))]
    if not isinstance(payload, dict) or payload.get("categories") != dates:
        return None
    values = payload.get("sparklineData")
    if not isinstance(values, list) or len(values) != len(dates):
        return None
    if any(type(value) is not int or not 0 <= value <= 2**53 - 1 for value in values):
        return None
    total = sum(values)
    return total if total <= 2**53 - 1 else None


class WeeklyTrafficWorker:
    def __init__(self, sessions: sessionmaker, panel: PanelApiService) -> None:
        self.sessions = sessions
        self.panel = panel

    async def tick(self) -> None:
        now = datetime.now(UTC)
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        due = max(day, now - timedelta(minutes=15))
        async with self.sessions() as session:
            rows = (
                await session.execute(
                    select(ServiceConnection.service_id, ServiceConnection.panel_user_uuid)
                    .join(UserService, UserService.id == ServiceConnection.service_id)
                    .where(
                        UserService.user_id.is_not(None),
                        ServiceConnection.panel_user_uuid.is_not(None),
                        or_(
                            ServiceConnection.weekly_checked_at.is_(None),
                            ServiceConnection.weekly_checked_at < due,
                            ServiceConnection.weekly_identity.is_distinct_from(
                                ServiceConnection.panel_user_uuid
                            ),
                        ),
                    )
                    .order_by(
                        ServiceConnection.weekly_checked_at.asc().nulls_first(),
                        ServiceConnection.service_id,
                    )
                    .limit(40)
                )
            ).all()
        for service_id, identity in rows:
            checked = datetime.now(UTC)
            end = checked.date()
            try:
                payload = await self.panel.get_user_bandwidth_stats(
                    identity,
                    start=(end - timedelta(days=6)).isoformat(),
                    end=end.isoformat(),
                    top_nodes_limit=1,
                )
                total = weekly_total(payload, end)
            except Exception:
                logger.warning("Weekly traffic observation unavailable for service %s", service_id)
                total = None
            async with self.sessions() as session:
                await session.execute(
                    update(ServiceConnection)
                    .where(
                        ServiceConnection.service_id == service_id,
                        ServiceConnection.panel_user_uuid == identity,
                        or_(
                            ServiceConnection.weekly_checked_at.is_(None),
                            ServiceConnection.weekly_checked_at < checked,
                        ),
                    )
                    .values(weekly_identity=identity, weekly_checked_at=checked, weekly_bytes=total)
                )
                await session.commit()

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except Exception:
                logger.exception("Weekly traffic collection will retry")
            await asyncio.sleep(30)
