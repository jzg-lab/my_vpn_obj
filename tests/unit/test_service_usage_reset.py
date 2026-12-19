"""An administrator can refill one service without resetting its panel counters."""

from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from pydantic import ValidationError
from sqlalchemy import func, select

from bot.app.web.admin_api_impl.auth import admin_auth_middleware
from bot.app.web.context import PANEL_SERVICE, SESSION_FACTORY, SETTINGS
from bot.app.web.service_routes import setup_service_admin_routes
from bot.app.web.webapp_auth import create_webapp_session_token
from bot.services.service_reconciliation import observe_reset_usage
from config.service_changes import ServiceChange
from config.service_periods import as_utc
from config.settings import Settings
from db.dal.service_changes_dal import change_service
from db.dal.user_services_dal import ServiceConflict, activate_service, save_plan
from db.models import User
from db.service_models import ServiceConnection, ServiceOrder, UserService
from tests.unit.test_service_changes import ServiceChangeTestCase
from tests.unit.test_user_services import sample_terms


@pytest.mark.parametrize(
    "body",
    [
        {"action": "reset_usage"},
        {"action": "reset_usage", "expected_cycle_ends_at": "2027-01-01T00:00:00"},
        {"action": "reset_usage", "expected_cycle_ends_at": "2027-01-01T00:00:00Z", "days": 1},
        {"action": "resume", "expected_cycle_ends_at": "2027-01-01T00:00:00Z"},
    ],
)
def test_reset_requires_its_own_explicit_period(body: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        ServiceChange.model_validate(body)


class ServiceUsageResetTests(ServiceChangeTestCase):
    async def monthly(self) -> tuple[UserService, dict[str, Any]]:
        async with self.sessions.begin() as session:
            plan = await save_plan(
                session, terms=sample_terms(traffic_rule="monthly"), enabled=True, actor_id=1
            )
            service, _, _ = await activate_service(
                session,
                user_id=1,
                actor_id=1,
                plan_id=plan.id,
                expected_revision=1,
                idempotency_key="monthly",
            )
        _, remote = await self.prepare(service, ready=True)
        return service, remote

    async def reset(self, service: UserService, *, key: str = "reset", owner: int = 1):
        async with self.sessions.begin() as session:
            return await change_service(
                session,
                service_id=service.id,
                user_id=owner,
                actor_id=1,
                expected_revision=service.revision,
                idempotency_key=key,
                change=ServiceChange(
                    action="reset_usage",
                    expected_cycle_ends_at=as_utc(service.cycle_ends_at)
                    if service.cycle_ends_at
                    else None,
                ),
                observe_reset=partial(observe_reset_usage, self.panel),
            )

    async def test_exhausted_renewal_waits_for_reset_and_retry_keeps_new_usage(self) -> None:
        service, remote = await self.monthly()
        other, _, _ = await self.activate("untouched")
        remote["userTraffic"] = {"usedTrafficBytes": 10100, "lifetimeUsedTrafficBytes": 10100}
        await self.sync(service, self.panel)
        renewed, _, _ = await self.change(service)
        await self.sync(service, self.panel)
        assert remote["status"] == "DISABLED" and renewed.used_bytes == 10100
        # A late pre-reset sample must appear in history.
        remote["userTraffic"] = {"usedTrafficBytes": 10200, "lifetimeUsedTrafficBytes": 10200}
        saved, order, duplicate = await self.reset(renewed)
        assert not duplicate and saved.used_bytes == 0 and saved.quota_bytes == 10000
        assert as_utc(saved.expires_at) == as_utc(renewed.expires_at)
        assert as_utc(saved.cycle_ends_at) == service.cycle_ends_at
        assert as_utc(saved.cycle_started_at) == service.cycle_started_at
        assert order.kind == "reset_usage" and order.actor_id == 1
        assert (
            order.snapshot["before"]["used_bytes"] == order.snapshot["usage_total_bytes"] == 10200
        )
        assert order.snapshot["used_bytes"] == 0
        assert remote["trafficLimitBytes"] == 10000
        update = self.panel.update_user_details_on_panel.side_effect
        self.panel.update_user_details_on_panel.side_effect = TimeoutError()
        assert (await self.sync(saved, self.panel)).sync_pending
        self.panel.update_user_details_on_panel.side_effect = update
        remote["userTraffic"] = {"usedTrafficBytes": 10300, "lifetimeUsedTrafficBytes": 10300}
        connection = await self.sync(saved, self.panel)
        assert not connection.sync_pending and connection.usage_total_bytes == 10300
        assert remote["status"] == "ACTIVE" and remote["trafficLimitBytes"] == 20200
        self.panel.reset_mock()
        replay, same, duplicate = await self.reset(renewed)
        assert duplicate and order.id == same.id and replay.used_bytes == 100
        self.panel.get_user_by_uuid_lookup.assert_not_awaited()
        with self.assertRaisesRegex(ServiceConflict, "service_revision_changed"):
            await self.reset(renewed, key="stale")
        async with self.sessions() as session:
            untouched = await session.get(UserService, other.id)
            assert untouched and untouched.revision == 1 and untouched.used_bytes == 0
            assert (
                await session.scalar(
                    select(func.count())
                    .select_from(ServiceOrder)
                    .where(ServiceOrder.kind == "reset_usage")
                )
                == 1
            )

    async def test_partial_reset_preserves_reconciled_offset_and_restrictions(self) -> None:
        service, remote = await self.monthly()
        paused, _, _ = await self.change(service, "pause")
        async with self.sessions.begin() as session:
            user = await session.get(User, 1)
            connection = await session.get(ServiceConnection, service.id)
            saved = await session.get(UserService, service.id)
            assert user and connection and saved
            user.is_banned = True
            saved.used_bytes = 7000
            connection.usage_total_bytes = 17000
            connection.usage_raw_bytes = 4000
            connection.usage_lifetime_offset = 500
        remote["userTraffic"] = {"usedTrafficBytes": 4500, "lifetimeUsedTrafficBytes": 5000}
        reset, order, _ = await self.reset(paused)
        assert order.snapshot["before"]["used_bytes"] == 7500
        assert order.snapshot["usage_total_bytes"] == 17500
        assert reset.desired_status == "paused" and reset.used_bytes == 0
        connection = await self.sync(reset, self.panel)
        assert remote["trafficLimitBytes"] == 14500 and remote["status"] == "DISABLED"
        assert connection.usage_lifetime_offset == 500
        assert connection.usage_total_bytes == 17500

    async def test_total_renewal_preserves_usage_and_reset_restores_one_allowance(self) -> None:
        service, _, _ = await self.activate("total")
        _, remote = await self.prepare(service, ready=True)
        remote["userTraffic"] = {"usedTrafficBytes": 9000, "lifetimeUsedTrafficBytes": 9000}
        await self.sync(service, self.panel)
        renewed, _, _ = await self.change(service)
        assert renewed.used_bytes == 9000
        assert as_utc(renewed.expires_at) == as_utc(service.expires_at) + timedelta(days=31)
        reset, order, duplicate = await self.reset(renewed)
        assert not duplicate and order.snapshot["before"]["used_bytes"] == 9000
        assert reset.used_bytes == 0 and reset.quota_bytes == 10000
        assert as_utc(reset.expires_at) == as_utc(renewed.expires_at)
        assert reset.cycle_started_at is None and reset.cycle_ends_at is None
        connection = await self.sync(reset, self.panel)
        assert connection.usage_total_bytes == 9000 and remote["trafficLimitBytes"] == 19000
        _, same, duplicate = await self.reset(renewed)
        assert duplicate and same.id == order.id
        reset.cycle_ends_at = datetime.now(UTC)
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(reset, key="invalid-cycle")

    async def test_expired_service_requires_renewal_before_reset(self) -> None:
        service, _, _ = await self.activate("expired")
        await self.prepare(service, ready=True)
        async with self.sessions.begin() as session:
            saved = await session.get(UserService, service.id)
            assert saved
            saved.starts_at = datetime.now(UTC) - timedelta(days=31)
            saved.expires_at = datetime.now(UTC) - timedelta(days=1)
        self.panel.reset_mock()
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(service)
        self.panel.get_user_by_uuid_lookup.assert_not_awaited()

    async def test_wrong_owner_and_changed_or_pending_month_are_rejected_before_lookup(
        self,
    ) -> None:
        service, _ = await self.monthly()
        self.panel.reset_mock()
        with self.assertRaisesRegex(ServiceConflict, "service_not_found"):
            await self.reset(service, owner=2)
        assert service.cycle_ends_at
        service.cycle_ends_at += timedelta(days=1)
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(service)
        service.cycle_ends_at -= timedelta(days=1)
        async with self.sessions.begin() as session:
            connection = await session.get(ServiceConnection, service.id)
            assert connection
            connection.cycle_cutover_bytes = 123
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(service)
        self.panel.get_user_by_uuid_lookup.assert_not_awaited()

    async def test_missing_or_foreign_panel_observation_cannot_refill(self) -> None:
        service, remote = await self.monthly()
        remote["description"] = "other service"
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(service)
        self.panel.get_user_by_uuid_lookup.side_effect = TimeoutError()
        with self.assertRaisesRegex(ServiceConflict, "usage_reset_unavailable"):
            await self.reset(service)
        async with self.sessions() as session:
            saved = await session.get(UserService, service.id)
            assert saved and saved.revision == 1

    @pytest.mark.filterwarnings(
        "ignore:It is recommended to use web.RequestKey: aiohttp.web_exceptions.NotAppKeyWarning"
    )
    async def test_http_admin_only_and_counter_regression_remains_locked(self) -> None:
        service, remote = await self.monthly()
        assert service.cycle_ends_at
        settings = Settings(
            POSTGRES_USER="test",
            POSTGRES_PASSWORD="test",
            BOT_TOKEN="1234567890:AA_secret_bot_token_value",
            PANEL_WRITE_MODE="live",
            _env_file=None,
        )
        app = web.Application(middlewares=[admin_auth_middleware])
        app[SETTINGS] = settings
        app[SESSION_FACTORY] = self.sessions
        app[PANEL_SERVICE] = self.panel
        setup_service_admin_routes(app)
        path = f"/api/admin/services/{service.id}/changes"
        admin = {"Authorization": "Bearer " + create_webapp_session_token(settings, 1)}
        user = {"Authorization": "Bearer " + create_webapp_session_token(settings, 2)}
        payload = {
            "user_id": 1,
            "expected_revision": 1,
            "idempotency_key": "reset-http",
            "change": {
                "action": "reset_usage",
                "expected_cycle_ends_at": service.cycle_ends_at.isoformat(),
            },
        }
        async with TestClient(TestServer(app)) as client:
            assert (await client.post(path, json=payload, headers=user)).status == 403
            remote["userTraffic"] = {"usedTrafficBytes": 9000, "lifetimeUsedTrafficBytes": 9000}
            response = await client.post(path, json=payload, headers=admin)
            assert response.status == 200, await response.text()
            result = await response.json()
            assert result["ok"] and result["service"]["used_bytes"] == 0
            assert (
                result["service"]["sync_pending"] and result["service"]["usage_total_bytes"] == 9000
            )
            assert result["order"]["snapshot"]["before"]["used_bytes"] == 9000
            remote["userTraffic"] = {"usedTrafficBytes": 9200, "lifetimeUsedTrafficBytes": 9200}
            await self.sync(service, self.panel)
            remote["userTraffic"] = {"usedTrafficBytes": 9100, "lifetimeUsedTrafficBytes": 9100}
            payload.update(expected_revision=2, idempotency_key="regression")
            assert (await client.post(path, json=payload, headers=admin)).status == 409
        async with self.sessions() as session:
            connection = await session.get(ServiceConnection, service.id)
            saved = await session.get(UserService, service.id)
            assert connection and connection.usage_error == "panel_usage_regressed"
            assert saved and saved.revision == 2 and saved.used_bytes == 200
