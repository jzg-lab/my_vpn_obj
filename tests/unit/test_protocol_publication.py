"""Publish one line at a time from validated inbounds. No real panel calls."""

from datetime import UTC, datetime, timedelta
from typing import cast

import pytest

from bot.app.web.admin_console_resource_schemas import ConsoleResourceCatalogOut
from bot.services.protocol_publication import protocol_type
from bot.services.resource_operation_runner import run_pending_resource_operation
from bot.services.resource_operations import CHANGE_ADAPTER
from bot.services.resource_preview_catalog import build_resource_catalog
from bot.services.resource_preview_panel import read_preview_inventory
from bot.services.resource_preview_read import stable_resource_preview
from bot.services.service_publication import project_lines
from db.dal.user_services_dal import ServiceConflict
from tests.unit.test_admin_console_resource_preview import G1, G2, H1, I1, I2, N1, P1, SECRET
from tests.unit.test_resource_operations import ResourceOperationDatabaseCase


class ProtocolPublicationTests(ResourceOperationDatabaseCase):
    async def asyncSetUp(self) -> None:
        await super().asyncSetUp()
        self.node = self.rows("/nodes")[0]
        self.node.update(
            isConnected=True, isConnecting=False, versions={"node": "3.4.2", "xray": "26.3.0"}
        )
        self.profile = self.rows("/config-profiles", "configProfiles")[0]
        inbounds = cast(list[dict[str, object]], self.profile["inbounds"])
        inbounds[0]["tag"] = "alpha"
        inbounds[1]["tag"] = "beta"
        self.profile["config"] = {
            "inbounds": [
                {
                    "protocol": "vless",
                    "tag": "alpha",
                    "streamSettings": {"network": "tcp", "security": "reality"},
                },
                {
                    "protocol": "hysteria",
                    "tag": "beta",
                    "settings": {"version": 2},
                    "streamSettings": {
                        "network": "hysteria",
                        "security": "tls",
                        "tlsSettings": {"key": SECRET},
                    },
                },
            ]
        }
        self.catalog = await self.load_catalog()

    async def load_catalog(self) -> ConsoleResourceCatalogOut:
        return build_resource_catalog(await read_preview_inventory(self.panel))

    def hy2(self) -> dict[str, object]:
        choice = next(
            item
            for item in self.catalog.protocol_options
            if item.node_id == N1 and item.inbound_id == I2
        )
        assert not choice.blockers
        return {
            "operation": "host_create",
            "name": "HY2 - Hong Kong",
            "profile_id": P1,
            "inbound_id": I2,
            "address": "hk.example.test",
            "port": 443,
            "node_ids": [N1],
            "group_mode": "ALLOW_ONLY",
            "group_ids": [G2],
            "is_hidden": False,
            "is_disabled": False,
            "publication": {
                "protocol": "hy2",
                "transport": "udp",
                "node_id": N1,
                "group_id": G2,
                "option_digest": choice.option_digest,
                "transport_confirmed": True,
                "certificate_expires_at": (datetime.now(UTC) + timedelta(days=60)).isoformat(),
            },
        }

    async def blockers(self, change: dict[str, object]) -> list[str]:
        async with self.sessions() as session:
            preview, _ = await stable_resource_preview(
                session, self.panel, CHANGE_ADAPTER.validate_python(change)
            )
            assert not preview.execution_available and not preview.fingerprint
            return list(preview.blockers)

    async def test_guided_creation_is_single_host_only_and_no_attestations_are_sent(self) -> None:
        assert SECRET not in self.catalog.model_dump_json()
        queued = await self.submit(self.hy2())
        await run_pending_resource_operation(self.sessions, self.panel)
        output = await self.output(queued.id)
        assert output.status == "succeeded"
        assert output.observation and output.observation.runtime == "unverified"
        self.writes.assert_awaited_once()
        assert self.writes.await_args is not None
        assert self.writes.await_args.args == ("POST", "/hosts")
        data = self.writes.await_args.kwargs["json"]
        assert "publication" not in data and data["nodes"] == [N1]
        assert data["internalSquads"] == {"mode": "ALLOW_ONLY", "squads": [G2]}
        assert data["remark"] == "HY2 - Hong Kong"

    async def test_same_endpoint_uses_protocol_and_rejects_ambiguous_links(
        self,
    ) -> None:
        host = self.rows("/hosts")[0]
        host.update(address="hk.example.test", remark="VLESS - Hong Kong")
        await self.submit(self.hy2())
        await run_pending_resource_operation(self.sessions, self.panel)
        catalog = await self.load_catalog()
        links = [
            f"vless://{SECRET}@hk.example.test:443#VLESS%20-%20Hong%20Kong",
            f"hysteria2://{SECRET}@hk.example.test:443/?sni={SECRET}#HY2%20-%20Hong%20Kong",
            f"hy2://{SECRET}@hk.example.test:443#renamed",
            f"vless://{SECRET}@[invalid:443#test",
        ]
        evidence = project_lines(catalog, links)
        assert SECRET not in evidence.model_dump_json()
        assert len(evidence.matched_host_ids) == 2
        assert evidence.duplicates == 1 and evidence.unclassified == 1
        assert len(evidence.renamed_host_ids) == 1 and H1 not in evidence.renamed_host_ids
        catalog.hosts.append(
            next(h for h in catalog.hosts if h.id == H1).model_copy(update={"id": "duplicate"})
        )
        ambiguous = project_lines(catalog, links)
        assert H1 not in ambiguous.matched_host_ids and ambiguous.unclassified == 2

    async def test_existing_host_only_extends_prior_scope_and_requires_matching_inbound(
        self,
    ) -> None:
        self.rows("/hosts")[0]["internalSquads"] = {"mode": "ALLOW_ONLY", "squads": [G1]}
        self.rows("/internal-squads", "internalSquads")[1]["inbounds"] = [
            {"uuid": I2},
            {"uuid": I1},
        ]
        catalog = await self.load_catalog()
        option = next(
            item
            for item in catalog.protocol_options
            if item.node_id == N1 and item.inbound_id == I1
        )
        assert option.host_ids == [H1]
        change: dict[str, object] = {
            "operation": "host_update",
            "target_id": H1,
            "patch": {"group_mode": "ALLOW_ONLY", "group_ids": [G2]},
            "publication": {
                "protocol": "vless",
                "transport": "tcp",
                "node_id": N1,
                "group_id": G2,
                "option_digest": option.option_digest,
                "transport_confirmed": True,
                "certificate_expires_at": None,
            },
        }
        assert "protocol_scope" in await self.blockers(change)
        change["patch"] = {"group_mode": "ALLOW_ONLY", "group_ids": [G1, G2]}
        self.rows("/hosts")[0]["port"] = 8443
        assert "protocol_changed" in await self.blockers(change)
        self.rows("/hosts")[0]["port"] = 443
        queued = await self.submit(change)
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(queued.id)).status == "succeeded"
        assert self.writes.await_args is not None
        assert self.writes.await_args.kwargs["json"] == {
            "uuid": H1,
            "internalSquads": {"mode": "ALLOW_ONLY", "squads": [G1, G2]},
        }

        restore: dict[str, object] = {
            "operation": "host_update",
            "target_id": H1,
            "patch": {"group_mode": "ALLOW_ONLY", "group_ids": [G1]},
        }
        host = self.rows("/hosts")[0]
        host["path"] = "changed-outside"
        with pytest.raises(ServiceConflict, match="resource_recovery_invalid"):
            await self.submit(restore, key="revert", recovery_of=queued.id)
        host["path"] = SECRET
        recovery = await self.submit(restore, key="revert", recovery_of=queued.id)
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(recovery.id)).status == "succeeded"
        assert host["internalSquads"] == {"mode": "ALLOW_ONLY", "squads": [G1]}

    async def test_new_publication_can_only_be_withdrawn_after_exact_readback(self) -> None:
        queued = await self.submit(self.hy2())
        await run_pending_resource_operation(self.sessions, self.panel)
        record = await self.output(queued.id)
        assert record.target_id and record.observation and record.observation.publication_digest
        host = self.rows("/hosts")[-1]
        change: dict[str, object] = {
            "operation": "host_update",
            "target_id": record.target_id,
            "patch": {"is_disabled": True},
        }
        with pytest.raises(ServiceConflict, match="resource_recovery_invalid"):
            await self.submit(
                {**change, "patch": {"is_hidden": True}}, key="withdraw", recovery_of=queued.id
            )
        tags = host.pop("tags")
        with pytest.raises(ServiceConflict, match="resource_recovery_invalid"):
            await self.submit(change, key="withdraw", recovery_of=queued.id)
        host["tags"] = tags
        host["port"] = 8443
        with pytest.raises(ServiceConflict, match="resource_recovery_invalid"):
            await self.submit(change, key="withdraw", recovery_of=queued.id)
        host["port"] = 443
        withdrawal = await self.submit(change, key="withdraw", recovery_of=queued.id)
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(withdrawal.id)).status == "succeeded"
        assert len(self.rows("/hosts")) == 2 and host["isDisabled"] is True
        assert self.rows("/hosts")[0]["isDisabled"] is False
        assert self.writes.await_args and self.writes.await_args.kwargs["json"] == {
            "uuid": record.target_id,
            "isDisabled": True,
        }

    async def test_unanswered_publication_is_never_replayed(self) -> None:
        self.lose_reply = True
        queued = await self.submit(self.hy2())
        await run_pending_resource_operation(self.sessions, self.panel)
        await run_pending_resource_operation(self.sessions, self.panel)
        result = await self.output(queued.id)
        assert result.status == "unknown" and not result.can_retry
        assert result.observation and result.observation.correlation == "creation_marker"
        assert result.observation.configuration == "matched"
        self.writes.assert_awaited_once()

    async def test_disabled_node_or_changed_protocol_is_not_reused(self) -> None:
        assert (
            protocol_type({"protocol": "hysteria", "streamSettings": {"network": "hysteria"}})
            == "hy2"
        )
        assert (
            protocol_type(
                {"protocol": "hysteria", "streamSettings": {"hysteriaSettings": {"version": 1}}}
            )
            is None
        )
        assert protocol_type({"protocol": "vless", "tag": "hy2"}) == "vless"
        assert protocol_type({"protocol": "other", "tag": "hy2"}) is None
        self.node["isConnected"] = False
        assert "protocol_node_offline" in await self.blockers(self.hy2())
        self.node["isConnected"] = True
        self.node["versions"] = {"xray": SECRET, "node": SECRET}
        catalog = await self.load_catalog()
        assert SECRET not in catalog.model_dump_json()
        assert "protocol_version_unknown" in catalog.protocol_options[0].blockers

    async def test_no_publication_if_udp_certificate_or_node_not_ready(self) -> None:
        for key, value, code in [
            ("transport_confirmed", False, "protocol_transport"),
            ("transport", "tcp", "protocol_transport"),
            ("certificate_expires_at", None, "protocol_certificate"),
            ("certificate_expires_at", "2001-01-01T00:00:00Z", "protocol_certificate"),
            ("protocol", "vless", "protocol_changed"),
            ("group_id", G1, "protocol_group_missing"),
        ]:
            change = self.hy2()
            evidence = change["publication"]
            assert isinstance(evidence, dict)
            evidence[key] = value
            assert code in await self.blockers(change)
        assert "protocol_duplicate" in await self.blockers({**self.hy2(), "name": "Host"})
        self.node["isConnecting"] = True
        assert "protocol_node_offline" in await self.blockers(self.hy2())
        self.writes.assert_not_awaited()

    async def test_vless_success_is_preserved_when_another_protocol_fails(self) -> None:
        self.rows("/hosts").clear()
        self.catalog = await self.load_catalog()
        option = next(
            o for o in self.catalog.protocol_options if o.node_id == N1 and o.inbound_id == I1
        )
        vless = self.hy2()
        vless.update(name="VLESS - Hong Kong", inbound_id=I1, group_ids=[G1])
        evidence = vless["publication"]
        assert isinstance(evidence, dict)
        evidence.update(
            protocol="vless",
            transport="tcp",
            group_id=G1,
            certificate_expires_at=None,
            option_digest=option.option_digest,
        )
        first = await self.submit(vless, key="vless")
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(first.id)).status == "succeeded"
        self.catalog = await self.load_catalog()
        self.reject = True
        second = await self.submit(self.hy2(), key="hy2")
        await run_pending_resource_operation(self.sessions, self.panel)
        assert (await self.output(second.id)).status == "failed"
        assert len(self.rows("/hosts")) == 1
        assert self.rows("/hosts")[0]["remark"] == "VLESS - Hong Kong"
        assert (await self.output(first.id)).status == "succeeded"

    async def test_shared_profile_modified_after_confirmation_blocks_worker(self) -> None:
        queued = await self.submit(self.hy2())
        config = self.profile["config"]
        assert isinstance(config, dict)
        config["routing"] = {"changed": True}
        await run_pending_resource_operation(self.sessions, self.panel)
        self.writes.assert_not_awaited()
        assert (await self.output(queued.id)).status == "failed"
