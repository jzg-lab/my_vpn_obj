from __future__ import annotations

import hashlib
import ipaddress
import json
import stat
from pathlib import Path
from typing import Literal
from uuid import UUID

import aiohttp
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from config.settings import Settings


class EgressProvisioningError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class EgressRoute(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    node_uuid: UUID
    inbound_uuid: UUID
    socket_path: str = Field(min_length=1, max_length=200)
    expected_exit_ip: str
    probe_origin_ip: str
    probe_origin_host: str = Field(min_length=1, max_length=253)
    probe_url: str = Field(default="https://check.invalid/", max_length=253)
    client_socks_port: int = Field(strict=True, ge=1, le=65535)
    forwarder_port: int = Field(default=19080, strict=True, ge=1, le=65535)
    allowed_upstreams: list[str] = Field(min_length=1, max_length=32)
    unit_instance: str = "egress"
    config_path: str = "/etc/my-vpn-egress/route.json"

    @field_validator("allowed_upstreams")
    @classmethod
    def unique_upstreams(cls, values: list[str]) -> list[str]:
        if not values or len(values) != len(set(values)):
            raise ValueError("invalid_egress_upstreams")
        for value in values:
            host, separator, port = value.rpartition(":")
            if not separator or not host or not port.isdecimal() or not 1 <= int(port) <= 65535:
                raise ValueError("invalid_egress_upstream")
        return values

    @property
    def expected_ip(self) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
        return ipaddress.ip_address(self.expected_exit_ip)

    @property
    def origin_ip(self) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
        return ipaddress.ip_address(self.probe_origin_ip)


class EgressRouteManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    routes: list[EgressRoute] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_routes(self) -> EgressRouteManifest:
        bindings = [(route.node_uuid, route.inbound_uuid) for route in self.routes]
        sockets = [route.socket_path for route in self.routes]
        ports = [
            port
            for route in self.routes
            for port in (route.forwarder_port, route.client_socks_port)
        ]
        if len(ports) != len(set(ports)):
            raise ValueError("duplicate_egress_port")
        if len(bindings) != len(set(bindings)) or len(sockets) != len(set(sockets)):
            raise ValueError("duplicate_egress_route")
        return self

    def find(self, node_uuid: UUID, inbound_uuid: UUID) -> EgressRoute | None:
        return next(
            (
                route
                for route in self.routes
                if route.node_uuid == node_uuid and route.inbound_uuid == inbound_uuid
            ),
            None,
        )


def configured_manifest(settings: Settings) -> EgressRouteManifest:
    raw = settings.ADMIN_EGRESS_EXECUTOR_MANIFEST
    if not raw or not Path(raw).is_absolute():
        raise EgressProvisioningError("executor_not_provisioned")
    path = Path(raw)
    try:
        if path.is_symlink():
            raise EgressProvisioningError("executor_not_provisioned")
        info = path.stat(follow_symlinks=False)
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_uid != 0:
            raise EgressProvisioningError("executor_not_provisioned")
        manifest = EgressRouteManifest.model_validate(json.loads(path.read_text(encoding="utf-8")))
    except EgressProvisioningError:
        raise
    except (OSError, ValueError, TypeError, ValidationError):
        raise EgressProvisioningError("executor_not_provisioned") from None
    bindings: set[tuple[UUID, UUID]] = set()
    sockets: set[str] = set()
    ports: set[int] = set()
    for route in manifest.routes:
        socket_path = Path(route.socket_path)
        try:
            info = socket_path.lstat()
            expected_ip, origin_ip = route.expected_ip, route.origin_ip
        except (OSError, ValueError):
            raise EgressProvisioningError("executor_not_provisioned") from None
        binding = (route.node_uuid, route.inbound_uuid)
        if (
            binding in bindings
            or route.socket_path in sockets
            or any(port in ports for port in (route.forwarder_port, route.client_socks_port))
            or not socket_path.is_absolute()
            or socket_path.parent != Path("/run/my-vpn-egress")
            or not socket_path.name.endswith(".sock")
            or not stat.S_ISSOCK(info.st_mode)
            or info.st_uid != 0
            or expected_ip.version != origin_ip.version
            or not expected_ip.is_global
            or not origin_ip.is_global
            or not route.probe_origin_host.isascii()
        ):
            raise EgressProvisioningError("executor_not_provisioned")
        bindings.add(binding)
        sockets.add(route.socket_path)
        ports.add(route.forwarder_port)
    return manifest


class EgressExecutor:
    def __init__(self, route: EgressRoute) -> None:
        self.route = route

    async def request(
        self, operation: Literal["preview", "probe", "apply"], payload: dict[str, object]
    ) -> dict[str, object]:
        timeout = aiohttp.ClientTimeout(total=40, connect=2, sock_read=35)
        connector = aiohttp.UnixConnector(path=self.route.socket_path)
        try:
            async with (
                aiohttp.ClientSession(connector=connector, timeout=timeout) as session,
                session.post(
                    f"http://unix/v1/socks5/{operation}", json=payload, allow_redirects=False
                ) as response,
            ):
                if response.status != 200:
                    raise EgressProvisioningError("executor_unavailable")
                chunks: list[bytes] = []
                size = 0
                async for chunk in response.content.iter_chunked(4096):
                    size += len(chunk)
                    if size > 16_384:
                        raise EgressProvisioningError("executor_invalid_response")
                    chunks.append(chunk)
                result = json.loads(b"".join(chunks))
        except EgressProvisioningError:
            raise
        except (TimeoutError, aiohttp.ClientError, ValueError):
            raise EgressProvisioningError("executor_unavailable") from None
        if not isinstance(result, dict):
            raise EgressProvisioningError("executor_invalid_response")
        return result

    @staticmethod
    def fingerprint(value: dict[str, object]) -> str:
        return hashlib.sha256(
            json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
        ).hexdigest()
