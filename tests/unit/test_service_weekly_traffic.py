from datetime import UTC, date, datetime, timedelta
from typing import cast
from unittest.mock import AsyncMock

from sqlalchemy.orm import sessionmaker

from bot.app.web.admin_api_impl.users_detail import _filter_and_sort_users
from bot.services.panel_api_service import PanelApiService
from bot.services.service_weekly_traffic import WeeklyTrafficWorker, weekly_total
from db.dal.admin_console_customers_dal import summaries_for_customers
from db.service_models import ServiceConnection
from tests.unit.test_user_services import ServiceDatabaseTestCase


def sample(end: date, value: int) -> dict[str, object]:
    return {
        "categories": [(end - timedelta(days=i)).isoformat() for i in reversed(range(7))],
        "sparklineData": [value] * 7,
    }


def test_weekly_total_requires_all_seven_utc_dates_and_exact_bytes() -> None:
    end = date(2026, 1, 3)
    assert weekly_total(sample(end, 0), end) == 0
    for values in ([1] * 6, [0] * 6 + [None], [False] * 7, [-1] * 7, [2**53 - 1] * 7):
        assert weekly_total({**sample(end, 1), "sparklineData": values}, end) is None
    assert weekly_total(sample(end, 5), end + timedelta(days=1)) is None


class CustomerWeekTests(ServiceDatabaseTestCase):
    async def test_worker_snapshots_rank_all_owned_services_before_paging(self) -> None:
        targets = []
        for key, owner in (("a", 1), ("b", 1), ("c", 2)):
            service, _, _ = await self.activate(key, user_id=owner)
            async with self.sessions.begin() as session:
                connection = await session.get(ServiceConnection, service.id)
                assert connection
                connection.panel_user_uuid = key
            targets.append(service.id)
        panel = AsyncMock(spec=PanelApiService)
        panel.get_user_bandwidth_stats.side_effect = lambda identity, **kw: sample(
            date.fromisoformat(kw["end"]), {"a": 3, "b": 3, "c": 5}[identity]
        )
        worker = WeeklyTrafficWorker(cast(sessionmaker, self.sessions), panel)
        await worker.tick()
        await worker.tick()
        assert panel.get_user_bandwidth_stats.await_count == 3
        async with self.sessions.begin() as session:
            rows = await summaries_for_customers(session, [1, 2, 3], now=datetime.now(UTC))
            assert [rows[i]["weekly_bytes"] for i in (1, 2, 3)] == [42, 35, 0]
            page, _ = await _filter_and_sort_users(
                session, page=0, page_size=1, filter_value="all", sort_value="weekly_desc"
            )
            assert page[0].user_id == 1
            c = await session.get(ServiceConnection, targets[0])
            assert c
            c.weekly_checked_at = datetime.now(UTC) - timedelta(days=1)
            await session.flush()
            rows = await summaries_for_customers(session, [1, 2], now=datetime.now(UTC))
            assert rows[1]["weekly_bytes"] is None
            page, _ = await _filter_and_sort_users(
                session, page=0, page_size=1, filter_value="all", sort_value="weekly_desc"
            )
            assert page[0].user_id == 2
