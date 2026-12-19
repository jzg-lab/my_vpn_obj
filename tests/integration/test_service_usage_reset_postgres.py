"""A repeated admin reset reads one panel checkpoint under the account lock."""

import asyncio
from functools import partial
from typing import cast

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import sessionmaker

from bot.services.service_provisioning import provision_service_identity
from bot.services.service_reconciliation import observe_reset_usage
from config.service_changes import ServiceChange
from db.dal.service_changes_dal import change_service
from db.dal.user_services_dal import activate_service, save_plan
from db.service_models import ServiceConnection
from tests.integration.test_user_services_postgres import DATABASE_URL, scenario
from tests.unit.test_service_provisioning import panel_fixture
from tests.unit.test_user_services import sample_terms


@pytest.mark.skipif(not DATABASE_URL, reason="Disposable PostgreSQL URL is required")
def test_concurrent_reset_retries_share_one_observation_and_one_order() -> None:
    async def run(factory: async_sessionmaker[AsyncSession]) -> None:
        async with factory.begin() as session:
            plan = await save_plan(session, terms=sample_terms(), enabled=True, actor_id=1)
            service, _, _ = await activate_service(
                session,
                user_id=1,
                actor_id=1,
                plan_id=plan.id,
                expected_revision=1,
                idempotency_key="activate",
            )
        panel, users = panel_fixture()
        await provision_service_identity(cast(sessionmaker, factory), service.id, panel)
        async with factory.begin() as session:
            connection = await session.get(ServiceConnection, service.id)
            assert connection
            connection.state = "ready"
        users[f"svc_{service.id}"]["userTraffic"] = {
            "usedTrafficBytes": 9000,
            "lifetimeUsedTrafficBytes": 9000,
        }
        panel.reset_mock()

        async def reset() -> tuple[str, bool]:
            async with factory.begin() as session:
                updated, order, duplicate = await change_service(
                    session,
                    service_id=service.id,
                    user_id=1,
                    actor_id=1,
                    expected_revision=1,
                    idempotency_key="same-reset",
                    change=ServiceChange(action="reset_usage", expected_cycle_ends_at=None),
                    observe_reset=partial(observe_reset_usage, panel),
                )
                assert updated.used_bytes == 0 and updated.revision == 2
                assert order.snapshot["before"]["used_bytes"] == 9000
                return order.id, duplicate

        results = await asyncio.gather(*(reset() for _ in range(8)))
        assert len({order for order, _ in results}) == 1
        assert sum(not duplicate for _, duplicate in results) == 1
        panel.get_user_by_uuid_lookup.assert_awaited_once()

    scenario(run)
