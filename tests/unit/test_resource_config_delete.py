"""Deleting a host or group requires a verified scope and fresh absence readback."""

from unittest.mock import AsyncMock

import pytest

from bot.services.resource_operation_runner import run_pending_resource_operation
from bot.services.resource_operations import CHANGE_ADAPTER
from bot.services.resource_preview_read import read_resource_preview
from db.dal.user_services_dal import ServiceConflict, create_exit, save_plan
from tests.unit.test_admin_console_resource_preview import G1, G2, H1, N1, N2
from tests.unit.test_resource_operations import ResourceOperationDatabaseCase
from tests.unit.test_user_services import sample_terms


class ConfigRemovalTests(ResourceOperationDatabaseCase):
    async def preview(self, operation: str, target: str):
        async with self.sessions() as session:
            preview, _ = await read_resource_preview(
                session,
                self.panel,
                CHANGE_ADAPTER.validate_python({"operation": operation, "target_id": target}),
            )
            return preview

    async def test_group_references_members_and_all_profile_nodes(self) -> None:
        groups = self.rows("/internal-squads", "internalSquads")
        groups[0]["info"] = {"membersCount": 1}
        self.rows("/hosts")[0]["internalSquads"] = {"mode": "EXCLUDE", "squads": [G1]}
        async with self.sessions.begin() as session:
            resource = await create_exit(
                session, label="unused", ip_address="192.0.2.5", resource_pool="test", squad_uuid=G1
            )
        preview = await self.preview("group_delete", G1)
        assert set(preview.blockers) >= {
            "group_has_local_references",
            "group_has_members",
            "resource_has_related_hosts",
        }
        assert preview.related_plan_ids == [self.plan.id] and preview.related_exit_ids == [
            resource.id
        ]
        assert [host.id for host in preview.related_hosts] == [H1]
        assert preview.direct.node_ids == [N1] and preview.possible_reload.node_ids == [N1, N2]
        assert preview.fingerprint is None
        assert "group_members_unknown" in (await self.preview("group_delete", G2)).blockers

    async def test_group_removal_checks_members_again_before_single_write(self) -> None:
        groups = self.rows("/internal-squads", "internalSquads")
        groups[1]["info"] = {"membersCount": 0}
        operation = await self.submit({"operation": "group_delete", "target_id": G2})
        async with self.sessions.begin() as session:
            with pytest.raises(ServiceConflict, match="resource_operation_in_progress"):
                await save_plan(
                    session, terms=sample_terms(squad_uuids=[G2]), actor_id=1, enabled=True
                )
            with pytest.raises(ServiceConflict, match="resource_operation_in_progress"):
                await create_exit(
                    session,
                    label="held",
                    ip_address="192.0.2.2",
                    resource_pool="test",
                    squad_uuid=G2,
                )
            await save_plan(session, terms=sample_terms(squad_uuids=[G1]), actor_id=1, enabled=True)
        groups[1]["info"] = {"membersCount": 1}
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(operation.id)).status == "failed"
        self.writes.assert_not_awaited()

    async def test_host_and_group_delete_confirm_only_after_fresh_absence(self) -> None:
        groups = self.rows("/internal-squads", "internalSquads")
        for group in groups:
            group["info"] = {"membersCount": 0}

        async def remove(method: str, endpoint: str, **kwargs: object) -> dict[str, int]:
            path, target = endpoint.rsplit("/", 1)
            assert method == "DELETE" and "json" not in kwargs
            if path == "/hosts":
                self.rows(path).clear()
            else:
                self.payloads[path] = {
                    "total": len(groups) - 1,
                    "internalSquads": [g for g in groups if g["uuid"] != target],
                }
            return {"status_code": 204}

        for operation, target, path in [
            ("host_delete", H1, "/hosts"),
            ("group_delete", G2, "/internal-squads"),
        ]:
            self.panel._request_once = AsyncMock(side_effect=remove)
            submitted = await self.submit(
                {"operation": operation, "target_id": target}, key=operation
            )
            await run_pending_resource_operation(self.sessions, self.panel)
            result = await self.output(submitted.id)
            assert result.status == "succeeded" and result.observation
            assert (
                result.observation.values is None and result.observation.configuration == "matched"
            )
            assert result.observation.restart == (
                "accepted_unverified" if operation == "group_delete" else "not_requested"
            )
            self.panel._request_once.assert_awaited_once()
            assert self.panel._request_once.await_args.args == ("DELETE", f"{path}/{target}")
