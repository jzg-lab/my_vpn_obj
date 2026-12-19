"""Permanent service removal must fence the identity, owner, inventory and history."""

from datetime import UTC, datetime, timedelta
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from bot.app.web.admin_api_impl.auth import admin_auth_middleware
from bot.app.web.context import PANEL_SERVICE, SESSION_FACTORY, SETTINGS
from bot.app.web.service_routes import setup_service_admin_routes
from bot.app.web.webapp_auth import create_webapp_session_token
from bot.services.panel_dry_run_api_service import PanelDryRunApiService
from bot.services.service_deletion import delete_service
from bot.services.service_provisioning import ServiceProvisioningWorker
from bot.services.service_revocation import revoke_service_identity
from config.settings import Settings
from db.dal.service_accounts_dal import deletion_connections, merge_history
from db.dal.service_delivery_dal import record_exit_evidence, request_service_revocation
from db.dal.user_services_dal import (
    ServiceConflict,
    activate_service,
    current_plan_service,
    get_service,
    list_services,
    service_counts,
)
from db.service_models import (
    DedicatedExit,
    DedicatedExitAudit,
    ServiceConnection,
    ServiceOperationExecution,
    ServiceOrder,
    ServicePlan,
    ServiceUsagePeriod,
    UserService,
)
from tests.unit import test_service_delivery as delivery
from tests.unit.test_service_changes import ServiceChangeTestCase


class ServiceDeletionTests(ServiceChangeTestCase):
    async def remove(self, service: UserService, owner: int = 1) -> bool:
        deleted = await delete_service(
            cast(sessionmaker, self.sessions),
            self.panel,
            service_id=service.id,
            user_id=owner,
            actor_id=1,
            expected_revision=service.revision,
        )
        assert isinstance(deleted, bool)
        return deleted

    async def assert_removed(self, service: UserService) -> None:
        async with self.sessions() as session:
            assert await session.get(UserService, service.id) is None
            assert await session.get(ServicePlan, service.plan_id)
            for model in (
                ServiceConnection,
                ServiceOperationExecution,
                ServiceOrder,
                ServiceUsagePeriod,
                DedicatedExitAudit,
            ):
                assert (
                    await session.scalar(
                        select(model.service_id).where(model.service_id == service.id)
                    )
                    is None
                )

    async def test_ready_service_stops_before_removal_with_all_children(self) -> None:
        service, _, _ = await self.activate()
        other, _, _ = await self.activate("kept")
        panel, remote = await self.prepare(service, ready=True)
        now = datetime.now(UTC)
        async with self.sessions.begin() as session:
            session.add(
                ServiceUsagePeriod(
                    service_id=service.id,
                    cycle_started_at=now - timedelta(days=31),
                    cycle_ends_at=now,
                    used_bytes=44,
                    quota_bytes=100,
                    cutover_bytes=44,
                    next_started_at=now,
                    next_ends_at=now + timedelta(days=30),
                    created_at=now,
                )
            )

        async def remove(reference: str) -> bool:
            assert remote["status"] == "DISABLED" and remote["uuid"] == reference
            del self.remote_users[remote["username"]]
            return True

        panel.delete_user_from_panel.side_effect = remove
        assert await self.remove(service)
        panel.delete_user_from_panel.assert_awaited_once_with(remote["uuid"])
        await self.assert_removed(service)
        async with self.sessions() as session:
            assert await session.get(UserService, other.id)
            assert await session.get(ServiceConnection, other.id)
            assert await session.scalar(
                select(ServiceOrder.id).where(ServiceOrder.service_id == other.id)
            )
        reopened, _, _ = await self.activate("new", same_plan=True)
        assert reopened.id != service.id
        with pytest.raises(ServiceConflict, match="service_not_found"):
            await self.remove(service)
        async with self.sessions() as session:
            assert await session.get(UserService, reopened.id)

    async def test_lost_response_resumes_without_recreating_or_repeating_remote_delete(
        self,
    ) -> None:
        service, _, _ = await self.activate()
        panel, remote = await self.prepare(service)

        async def lost(reference: str) -> None:
            del self.remote_users[remote["username"]]
            raise TimeoutError

        panel.delete_user_from_panel.side_effect = lost
        assert not await self.remove(service)
        async with self.sessions() as session:
            pending = await session.get(ServiceConnection, service.id)
            assert pending and pending.delete_requested_at and pending.sync_pending
            with pytest.raises(ServiceConflict, match="service_delete_pending"):
                await merge_history(session, 1, 2)
            with pytest.raises(ServiceConflict, match="service_delete_pending"):
                await deletion_connections(session, 1)
            assert await service_counts(session, 1, datetime.now(UTC)) == (0, 0)
            assert await get_service(session, service.id, user_id=1) is None
            assert await current_plan_service(session, 1, service.plan_id, datetime.now(UTC))
        with pytest.raises(ServiceConflict, match="service_not_editable"):
            await self.activate("blocked", same_plan=True)
        await ServiceProvisioningWorker(cast(sessionmaker, self.sessions), panel).tick()
        await self.assert_removed(service)
        panel.delete_user_from_panel.assert_awaited_once()
        panel.create_panel_user.assert_awaited_once()

    async def test_foreign_or_still_active_identity_cannot_be_deleted(self) -> None:
        service, _, _ = await self.activate()
        panel, remote = await self.prepare(service, ready=True)
        name = remote["description"]
        remote["description"] = "foreign"
        assert not await self.remove(service)
        panel.update_user_status_on_panel.assert_not_awaited()
        remote["description"] = name
        panel.update_user_status_on_panel.side_effect = None
        assert not await self.remove(service)
        panel.delete_user_from_panel.assert_not_awaited()
        async with self.sessions() as session:
            assert await session.get(UserService, service.id)
            kinds = list(await session.scalars(select(ServiceOrder.kind)))
            assert kinds.count("delete") == 1

    async def test_delayed_delete_waits_for_confirmed_absence(self) -> None:
        service, _, _ = await self.activate()
        panel, remote = await self.prepare(service)
        panel.delete_user_from_panel.return_value = True
        assert not await self.remove(service)
        del self.remote_users[remote["username"]]
        panel.get_users_by_filter.side_effect = TimeoutError
        assert not await self.remove(service)
        panel.get_users_by_filter.side_effect = None
        panel.get_users_by_filter.return_value = []
        assert await self.remove(service)
        await self.assert_removed(service)

    async def test_legacy_revocation_is_not_converted_by_a_worker_or_customer_list(self) -> None:
        service, _, _ = await self.activate()
        async with self.sessions.begin() as session:
            service, _, _ = await request_service_revocation(
                session,
                user_id=1,
                service_id=service.id,
                actor_id=1,
                expected_revision=1,
                idempotency_key="previous",
                reason="Legacy revocation",
            )
        await revoke_service_identity(cast(sessionmaker, self.sessions), service.id, self.panel)
        async with self.sessions() as session:
            saved = await session.get(ServiceConnection, service.id)
            assert saved and saved.revoked_at and saved.delete_requested_at is None
            assert await get_service(session, service.id, user_id=1) is None
            assert await list_services(
                session, user_id=1, limit=20, offset=0, customer_view=True
            ) == ([], 0)
            assert (await list_services(session, user_id=1, limit=20, offset=0))[1] == 1
        assert await self.remove(service)
        await self.assert_removed(service)

    async def test_missing_or_simulated_panel_leaves_an_active_service_unchanged(self) -> None:
        service, _, _ = await self.activate()
        for panel in (None, AsyncMock(spec=PanelDryRunApiService)):
            with pytest.raises(ServiceConflict, match="service_connection_unconfirmed"):
                await delete_service(
                    cast(sessionmaker, self.sessions),
                    panel,
                    service_id=service.id,
                    user_id=1,
                    actor_id=1,
                    expected_revision=service.revision,
                )
        async with self.sessions() as session:
            row = await get_service(session, service.id, user_id=1)
            assert row and row.revision == service.revision and row.desired_status == "active"
            assert list(await session.scalars(select(ServiceOrder.kind))) == ["activate"]

    async def test_expired_pending_service_survives_a_local_failure_then_finishes(self) -> None:
        service, _, _ = await self.activate()
        panel, remote = await self.prepare(service)
        async with self.sessions.begin() as session:
            row = await session.get(UserService, service.id)
            assert row
            row.starts_at = datetime.now(UTC) - timedelta(days=40)
            row.expires_at = datetime.now(UTC) - timedelta(days=10)
            connection = await session.get(ServiceConnection, service.id)
            assert connection
            connection.usage_error = "panel_usage_regressed"
        remote["status"] = "EXPIRED"

        async def remove(reference: str) -> bool:
            assert reference == remote["uuid"]
            del self.remote_users[remote["username"]]
            return True

        panel.delete_user_from_panel.side_effect = remove
        with (
            patch(
                "bot.services.service_deletion.purge_disconnected_service",
                side_effect=RuntimeError("storage offline"),
            ),
            pytest.raises(RuntimeError, match="storage offline"),
        ):
            await self.remove(service)
        async with self.sessions() as session:
            connection = await session.get(ServiceConnection, service.id)
            assert connection and connection.delete_requested_at and connection.state == "pending"
            assert await session.get(UserService, service.id)
        await ServiceProvisioningWorker(cast(sessionmaker, self.sessions), panel).tick()
        await self.assert_removed(service)
        panel.delete_user_from_panel.assert_awaited_once()

    async def test_unconfirmed_create_does_not_disappear_on_empty_lookup(self) -> None:
        service, _, _ = await self.activate()
        async with self.sessions.begin() as session:
            connection = await session.get(ServiceConnection, service.id)
            assert connection
            connection.state = "error"
            connection.last_error = "panel_identity_unconfirmed"
        assert not await self.remove(service)
        async with self.sessions() as session:
            assert await session.get(UserService, service.id)

    async def test_dedicated_exit_waits_for_fresh_stop_evidence_after_service_is_gone(self) -> None:
        resource, service, plan = await delivery.allocate_dedicated(self)
        before = datetime.now(UTC)
        async with self.sessions.begin() as session:
            await record_exit_evidence(
                session,
                exit_id=resource.id,
                actor_id=1,
                action="verify",
                command={
                    "service_id": service.id,
                    "expected_revision": resource.revision,
                    "checked_at": before.isoformat(),
                    "idempotency_key": "old",
                    "observed_ip": resource.ip_address,
                    "fixed": True,
                    "exclusive": True,
                },
            )
        assert await self.remove(service)
        await self.assert_removed(service)
        async with self.sessions.begin() as session:
            row = await session.get(DedicatedExit, resource.id)
            assert row and row.reclaim_pending_since and not row.enabled
            assert row.service_id is None and row.verified_at is None
            with pytest.raises(ServiceConflict, match="exit_unavailable"):
                await activate_service(
                    session,
                    user_id=2,
                    actor_id=1,
                    plan_id=plan.id,
                    expected_revision=1,
                    exit_id=row.id,
                    idempotency_key="too-soon",
                )
            command = {
                "service_id": None,
                "expected_revision": row.revision,
                "checked_at": before.isoformat(),
                "idempotency_key": "release",
                "old_config_rejected": True,
                "connections_stopped": True,
            }
            with pytest.raises(ServiceConflict, match="exit_stop_unconfirmed"):
                await record_exit_evidence(
                    session, exit_id=row.id, actor_id=1, action="reclaim", command=command
                )
            command["checked_at"] = datetime.now(UTC).isoformat()
            await record_exit_evidence(
                session, exit_id=row.id, actor_id=1, action="reclaim", command=command
            )
            assert row.enabled and row.reclaim_pending_since is None and row.verified_at is None

    @pytest.mark.filterwarnings(
        "ignore:It is recommended to use web.RequestKey: aiohttp.web_exceptions.NotAppKeyWarning"
    )
    async def test_admin_only_and_exact_owner_and_revision_required(self) -> None:
        service, _, _ = await self.activate()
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
        path = f"/api/admin/services/{service.id}/delete"
        admin = {"Authorization": "Bearer " + create_webapp_session_token(settings, 1)}
        other = {"Authorization": "Bearer " + create_webapp_session_token(settings, 2)}
        body = {"user_id": 1, "expected_revision": 1}
        async with TestClient(TestServer(app)) as client:
            assert (await client.post(path, json=body, headers=other)).status == 403
            assert (
                await client.post(path, json={**body, "user_id": 2}, headers=admin)
            ).status == 404
            assert (
                await client.post(path, json={**body, "expected_revision": 2}, headers=admin)
            ).status == 409
            assert (
                await client.post(path, json={**body, "extra": "invalid"}, headers=admin)
            ).status == 400
            self.panel.get_users_by_filter.assert_not_awaited()
            response = await client.post(path, json=body, headers=admin)
            assert await response.json() == {"ok": True, "deleted": True}
            await self.assert_removed(service)
