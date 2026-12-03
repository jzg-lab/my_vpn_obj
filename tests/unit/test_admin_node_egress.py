"""Focused validation tests for the isolated egress executor boundary."""

import asyncio
import json
from uuid import uuid4

import pytest
from pydantic import ValidationError
from scripts.admin_node_egress_executor import Candidate, Executor, Manifest, Route

from bot.services.admin_node_egress import EgressRoute, EgressRouteManifest


def route_kwargs() -> dict[str, object]:
    return {
        "node_uuid": str(uuid4()),
        "inbound_uuid": str(uuid4()),
        "socket_path": "/run/my-vpn-egress/route.sock",
        "config_path": "/var/lib/my-vpn-egress/route.json",
        "unit_instance": "egress",
        "forwarder_port": 19081,
        "client_socks_port": 19080,
        "probe_origin_ip": "8.8.8.8",
        "probe_origin_host": "check.example.test",
        "expected_exit_ip": "1.1.1.1",
        "allowed_upstreams": ["203.0.113.8:1080"],
    }


def test_candidate_rejects_url_and_control_characters() -> None:
    with pytest.raises(ValidationError):
        Candidate(host="https://proxy.example.test", port=1080)
    with pytest.raises(ValidationError):
        Candidate(host="proxy.example.test", port=1080, password="bad\nsecret")


def test_manifest_rejects_duplicate_route_bindings() -> None:
    values = route_kwargs()
    first = Route(**values)
    with pytest.raises(ValidationError):
        Manifest(routes=[first, first])


def test_backend_manifest_rejects_duplicate_socket_and_port() -> None:
    values = route_kwargs()
    values["socket_path"] = "/run/my-vpn-egress/other.sock"
    values["node_uuid"] = uuid4()
    values["inbound_uuid"] = uuid4()
    first = EgressRoute(**route_kwargs())
    second = EgressRoute(**values)
    with pytest.raises(ValidationError):
        EgressRouteManifest(routes=[first, second])


@pytest.mark.parametrize("previous", [None, b'{\n  "host": "old.proxy"\n}\n'])
@pytest.mark.parametrize("outcome", ["verified", "failed", "external_change"])
def test_probe_preserves_config(tmp_path, monkeypatch, previous, outcome) -> None:
    from aiohttp.web import HTTPConflict

    path = tmp_path / "route.json"
    if previous is not None:
        path.write_bytes(previous)
        path.chmod(0o600)
    executor = Executor(Route(**(route_kwargs() | {"config_path": str(path)})))
    candidate = Candidate(host="203.0.113.8", port=1080, username="tester", password="temporary")
    external = b'{"host":"operator-change"}\n'

    async def probe():
        assert json.loads(path.read_bytes())["password"] == candidate.password
        if outcome == "external_change":
            path.write_bytes(external)
        return {"state": outcome}

    monkeypatch.setattr(executor, "route_probe", probe)
    if outcome == "external_change":
        with pytest.raises(HTTPConflict):
            asyncio.run(executor.probe_candidate(candidate))
        assert path.read_bytes() == external
    else:
        assert asyncio.run(executor.probe_candidate(candidate))["state"] == outcome
        assert (path.read_bytes() if path.exists() else None) == previous


@pytest.mark.parametrize("verified", [True, False])
@pytest.mark.parametrize("external_write", [True, False])
def test_confirm_apply_preserves_external_write(tmp_path, monkeypatch, verified, external_write):
    from aiohttp import web
    from aiohttp.test_utils import TestClient, TestServer

    path = tmp_path / "route.json"
    executor = Executor(Route(**(route_kwargs() | {"config_path": str(path)})))
    external = b'{"host":"external"}\n'

    async def probe():
        assert json.loads(path.read_bytes())["host"] == "203.0.113.8"
        if external_write:
            path.write_bytes(external)
        return {"state": "verified" if verified else "failed"}

    async def run():
        app = web.Application()
        app.router.add_post("/preview", executor.preview)
        app.router.add_post("/apply", executor.apply)
        async with TestClient(TestServer(app)) as client:
            preview = await client.post("/preview", json={"host": "203.0.113.8", "port": 1080})
            token = (await preview.json())["preview_token"]
            response = await client.post("/apply", json={"preview_token": token})
            if external_write:
                assert response.status == 409
                assert path.read_bytes() == external
            else:
                assert response.status == 200
                assert (await response.json())["state"] == ("applied" if verified else "failed")
                if verified:
                    assert json.loads(path.read_bytes())["upstream_port"] == 1080
                else:
                    assert not path.exists()

    monkeypatch.setattr(executor, "route_probe", probe)
    asyncio.run(run())
