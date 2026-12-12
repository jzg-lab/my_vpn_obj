"""Real aiohttp routes, roles and CSRF; only upstream reads/writes are faked."""

from unittest.mock import AsyncMock

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import func, select

from bot.app.web.admin_api_impl.auth import admin_auth_middleware
from bot.app.web.admin_console_node_onboarding_routes import (
    setup_admin_console_node_onboarding_routes,
)
from bot.app.web.admin_console_resource_operation_routes import (
    resource_private_response,
    setup_admin_console_resource_operation_routes,
)
from bot.app.web.admin_console_resource_routes import setup_admin_console_resource_routes
from bot.app.web.context import PANEL_SERVICE, SESSION_FACTORY, SETTINGS
from bot.app.web.webapp.assets import _csrf_protection_middleware
from bot.app.web.webapp_auth import create_webapp_session_token
from bot.services.service_change_sync import ServiceChangeWorker
from db.resource_operation_models import ResourceOperation
from tests.unit.test_admin_console_resource_preview import G1, G2, H1, I1, N1, P1, SECRET
from tests.unit.test_resource_operations import ResourceOperationDatabaseCase

PATH = "/api/admin/console/resources/operations"
DEPLOY = "/api/admin/console/nodes/onboarding/deployment"


def test_private_hook_is_added_once_in_both_setup_orders() -> None:
    for first, second in (
        (setup_admin_console_node_onboarding_routes, setup_admin_console_resource_operation_routes),
        (setup_admin_console_resource_operation_routes, setup_admin_console_node_onboarding_routes),
    ):
        app = web.Application()
        first(app)
        second(app)
        assert list(app.on_response_prepare).count(resource_private_response) == 1


@pytest.mark.filterwarnings(
    "ignore:It is recommended to use web.RequestKey: aiohttp.web_exceptions.NotAppKeyWarning"
)
class ResourceOperationHttpTests(ResourceOperationDatabaseCase):
    async def asyncSetUp(self) -> None:
        await super().asyncSetUp()
        app = web.Application(middlewares=[_csrf_protection_middleware, admin_auth_middleware])
        app[SETTINGS] = self.panel.settings
        app[SESSION_FACTORY] = self.sessions
        app[PANEL_SERVICE] = self.panel
        setup_admin_console_node_onboarding_routes(app)
        setup_admin_console_resource_operation_routes(app)
        setup_admin_console_resource_routes(app)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)
        self.token = create_webapp_session_token(self.panel.settings, 1)
        self.admin = {"Authorization": "Bearer " + self.token}

    async def test_all_roles_and_csrf_are_checked_before_sources_or_secret_generation(self) -> None:
        ordinary = {
            "Authorization": "Bearer " + create_webapp_session_token(self.panel.settings, 2)
        }
        for method, path in (
            ("GET", PATH),
            ("GET", PATH + "/" + "a" * 32),
            ("POST", PATH),
            ("POST", PATH + "/" + "a" * 32 + "/retry"),
            ("POST", PATH + "/" + "a" * 32 + "/reconcile"),
            ("POST", PATH + "/" + "a" * 32 + "/evidence"),
            ("POST", DEPLOY),
        ):
            response = await self.client.request(method, path, headers=ordinary, data=SECRET)
            assert response.status == 403
            assert response.headers["Cache-Control"] == "private, no-store"
            assert SECRET not in await response.text()
            if method == "POST":
                response = await self.client.post(
                    path, cookies={"rw_webapp_session": self.token}, json={}
                )
                assert response.status == 403
                assert response.headers["Cache-Control"] == "private, no-store"
        self.reads.assert_not_awaited()
        self.writes.assert_not_awaited()

    async def test_http_submit_commits_only_and_get_polls_the_same_worker_operation(self) -> None:
        change = {"operation": "node_disable", "target_id": N1}
        response = await self.client.post(
            "/api/admin/console/resources/preview", headers=self.admin, json={"change": change}
        )
        assert response.status == 200, await response.text()
        preview = await response.json()
        assert preview["execution_available"] is True
        body = {
            "change": change,
            "expected_fingerprint": preview["fingerprint"],
            "idempotency_key": "http-intent",
        }
        response = await self.client.post(PATH, headers=self.admin, json=body)
        assert response.status == 200, await response.text()
        accepted = await response.json()
        operation = accepted["operation"]
        assert operation["status"] == "pending" and operation["attempts"] == []
        assert response.headers["Cache-Control"] == "private, no-store"
        self.writes.assert_not_awaited()
        duplicate = await self.client.post(PATH, headers=self.admin, json=body)
        assert (await duplicate.json())["duplicate"] is True
        await ServiceChangeWorker(self.sessions, self.panel).tick()
        polled = await self.client.get(PATH + "/" + operation["id"], headers=self.admin)
        finished = await polled.json()
        assert finished["id"] == operation["id"] and finished["status"] == "succeeded"
        assert finished["observation"]["runtime"] == "unverified"
        assert SECRET not in await polled.text()
        history = await self.client.get(PATH, headers=self.admin)
        assert (await history.json())["total"] == 1
        assert (await history.json())["items"][0]["id"] == operation["id"]
        self.writes.assert_awaited_once()

    async def test_keygen_is_explicit_one_shot_private_and_not_persisted(self) -> None:
        generated = AsyncMock(return_value={"status_code": 200, "response": {"secretKey": SECRET}})
        self.panel._request_once = generated
        response = await self.client.post(
            DEPLOY, headers=self.admin, json={"management_port": 2222}
        )
        assert response.status == 200, await response.text()
        assert response.headers["Cache-Control"] == "private, no-store"
        body = await response.json()
        assert body["secret_key"] == SECRET and body["installation_performed"] is False
        assert body["credential_semantics"] == "new_node_certificate_existing_panel_ca"
        generated.assert_awaited_once()
        assert generated.await_args is not None
        assert generated.await_args.args == ("GET", "/keygen")
        assert generated.await_args.kwargs["log_full_response"] is False
        async with self.sessions() as session:
            assert await session.scalar(select(func.count()).select_from(ResourceOperation)) == 0
        self.panel.settings.PANEL_WRITE_MODE = "dry_run"
        generated.reset_mock()
        response = await self.client.post(
            DEPLOY, headers=self.admin, json={"management_port": 2222}
        )
        assert response.status == 409 and (await response.json())["error"] == "resource_dry_run"
        generated.assert_not_awaited()

    async def test_input_and_source_exceptions_never_echo_secrets(self) -> None:
        response = await self.client.post(PATH, headers=self.admin, json={"password": SECRET})
        assert response.status == 400 and SECRET not in await response.text()
        self.panel._request_once = AsyncMock(side_effect=RuntimeError(SECRET))
        response = await self.client.post(
            DEPLOY, headers=self.admin, json={"management_port": 2222}
        )
        assert response.status == 503 and SECRET not in await response.text()
        assert response.headers["Cache-Control"] == "private, no-store"

    async def test_host_edit_preserves_existing_groups_and_unrelated_fields(self) -> None:
        self.panel.settings.PANEL_RESOURCE_SCOPES = "hosts:update"
        self.rows("/hosts")[0]["internalSquads"] = {"mode": "ALLOW_ONLY", "squads": [G1]}
        patch = {
            "name": "Host",
            "node_ids": [N1],
            "profile_id": P1,
            "inbound_id": I1,
            "is_hidden": False,
            "is_disabled": False,
            "group_mode": "ALLOW_ONLY",
            "group_ids": [G1, G2],
        }
        change: dict[str, object] = {"operation": "host_update", "target_id": H1, "patch": patch}
        queued = await self.submit(change)
        await ServiceChangeWorker(self.sessions, self.panel).tick()
        assert (await self.output(queued.id)).status == "succeeded"
        assert self.writes.await_args is not None
        assert self.writes.await_args.kwargs["json"] == {
            "uuid": H1,
            "internalSquads": {"mode": "ALLOW_ONLY", "squads": [G1, G2]},
        }
        patch["name"] = "HY2 - Hong Kong"
        queued = await self.submit(change, key="rename")
        await ServiceChangeWorker(self.sessions, self.panel).tick()
        assert (await self.output(queued.id)).status == "succeeded"
        assert self.writes.await_args.kwargs["json"] == {"uuid": H1, "remark": "HY2 - Hong Kong"}

    async def test_unsupported_metadata_blocks_writes_even_without_version_text(self) -> None:
        self.payloads["/system/metadata"] = {"version": "4.0.0"}
        result = await self.client.get("/api/admin/console/resources/catalog", headers=self.admin)
        catalog = await result.json()
        assert not catalog["execution_available"]
        assert (
            next(p for p in catalog["permissions"] if p["operation"] == "host_update")["status"]
            == "unsupported"
        )

    async def test_host_scope_restricts_preview_and_submit_but_not_groups(self) -> None:
        self.panel.settings.PANEL_RESOURCE_SCOPES = "hosts:read, internal-squads:write"
        base = PATH.rsplit("/", 1)[0]
        catalog = await self.client.get(base + "/catalog", headers=self.admin)
        assert catalog.status == 200, await catalog.text()
        permissions = {p["operation"]: p for p in (await catalog.json())["permissions"]}
        assert permissions["hosts"]["status"] == "verified"
        assert permissions["group_inbounds"]["status"] == "declared"
        assert permissions["host_update"]["scope"] == "hosts:update"
        change = {"operation": "host_update", "target_id": H1, "patch": {"name": "HY2 - Hong Kong"}}
        response = await self.client.post(
            base + "/preview", headers=self.admin, json={"change": change}
        )
        preview = await response.json()
        assert preview["permission"]["status"] == "missing"
        assert preview["fingerprint"] and not preview["execution_available"]
        response = await self.client.post(
            PATH,
            headers=self.admin,
            json={
                "change": change,
                "expected_fingerprint": preview["fingerprint"],
                "idempotency_key": "blocked-host",
            },
        )
        assert (
            response.status == 403 and (await response.json())["error"] == "resource_scope_missing"
        )
        self.panel.settings.PANEL_RESOURCE_SCOPES = "hosts:update"
        catalog = await self.client.get(base + "/catalog", headers=self.admin)
        states = {p["operation"]: p["status"] for p in (await catalog.json())["permissions"]}
        assert states["host_update"] == "declared"
        assert states["host_create"] == states["host_delete"] == "missing"
        self.writes.assert_not_awaited()

    async def test_scope_removed_after_submit_stops_worker(self) -> None:
        queued = await self.submit()
        self.panel.settings.PANEL_RESOURCE_SCOPES = "nodes:read"
        await ServiceChangeWorker(self.sessions, self.panel).tick()
        self.writes.assert_not_awaited()
        assert (await self.output(queued.id)).error_code == "resource_scope_missing"

    async def test_past_receipt_is_separate_from_current_scope(self) -> None:
        self.reject = True
        await self.submit()
        await ServiceChangeWorker(self.sessions, self.panel).tick()
        for mode, status in (("live", "unknown"), ("dry_run", "dry_run")):
            self.panel.settings.PANEL_WRITE_MODE = mode
            result = await self.client.get(
                "/api/admin/console/resources/catalog", headers=self.admin
            )
            assert SECRET not in await result.text()
            row = next(
                p for p in (await result.json())["permissions"] if p["operation"] == "node_disable"
            )
            assert row["status"] == status
            assert row["last_result"] == "rejected" and row["last_attempt_at"]
