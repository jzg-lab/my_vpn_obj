#!/usr/bin/env python3
"""Route-bound SOCKS egress executor; only controls feature-owned local instances."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import hashlib
import ipaddress
import json
import os
import secrets
import signal
import stat
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

from aiohttp import web
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SOCKET_ROOT = Path("/run/my-vpn-egress")
CURL = "/usr/bin/curl"


class Route(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    node_uuid: str
    inbound_uuid: str
    socket_path: str
    config_path: str
    unit_instance: str = "egress"
    forwarder_port: int = Field(strict=True, ge=1, le=65535)
    client_socks_port: int = Field(strict=True, ge=1, le=65535)
    expected_exit_ip: str
    probe_origin_ip: str
    probe_origin_host: str
    allowed_upstreams: list[str] = Field(min_length=1, max_length=32)

    @model_validator(mode="after")
    def validate_route(self) -> Route:
        expected = ipaddress.ip_address(self.expected_exit_ip)
        origin = ipaddress.ip_address(self.probe_origin_ip)
        if not expected.is_global or not origin.is_global or expected.version != origin.version:
            raise ValueError("invalid_route_ip")
        if not self.probe_origin_host.isascii() or any(
            c in self.probe_origin_host for c in "/:@?#"
        ):
            raise ValueError("invalid_probe_origin_host")
        if not self.allowed_upstreams or len(set(self.allowed_upstreams)) != len(
            self.allowed_upstreams
        ):
            raise ValueError("invalid_upstreams")
        for upstream in self.allowed_upstreams:
            host, sep, port = upstream.rpartition(":")
            if not sep or not host or not port.isdecimal() or not 1 <= int(port) <= 65535:
                raise ValueError("invalid_upstream")
        for value in (self.socket_path, self.config_path):
            path = Path(value)
            if not path.is_absolute() or ".." in path.parts:
                raise ValueError("invalid_path")
        if Path(self.socket_path).parent != SOCKET_ROOT or not self.unit_instance.isalnum():
            raise ValueError("invalid_executor_binding")
        return self


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    routes: list[Route] = Field(min_length=1)

    @model_validator(mode="after")
    def unique(self) -> Manifest:
        bindings = [(r.node_uuid, r.inbound_uuid) for r in self.routes]
        sockets = [r.socket_path for r in self.routes]
        configs = [r.config_path for r in self.routes]
        ports = [
            port
            for route in self.routes
            for port in (route.forwarder_port, route.client_socks_port)
        ]
        if (
            len(bindings) != len(set(bindings))
            or len(sockets) != len(set(sockets))
            or len(configs) != len(set(configs))
            or len(ports) != len(set(ports))
        ):
            raise ValueError("duplicate_binding")
        return self


class Candidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    host: str = Field(min_length=1, max_length=253)
    port: int = Field(strict=True, ge=1, le=65535)
    username: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, max_length=255)

    @field_validator("host")
    @classmethod
    def valid_host(cls, value: str) -> str:
        if (
            not value.isascii()
            or any(c in value for c in "/\\@?#")
            or any(ord(c) < 33 for c in value)
        ):
            raise ValueError("invalid_host")
        try:
            ipaddress.ip_address(value.strip("[]"))
        except ValueError:
            if any(not p or len(p) > 63 for p in value.rstrip(".").split(".")):
                raise ValueError("invalid_host") from None
        return value.strip("[]")

    @field_validator("username", "password")
    @classmethod
    def valid_credential(cls, value: str | None) -> str | None:
        if value is not None and (not value or any(ord(c) < 32 or ord(c) == 127 for c in value)):
            raise ValueError("invalid_credentials")
        return value


class Executor:
    def __init__(self, route: Route) -> None:
        self.route = route
        self.pending: dict[str, tuple[datetime, Candidate, str]] = {}
        self.lock = asyncio.Lock()

    @staticmethod
    def atomic_private(path: Path, value: bytes | dict[str, object]) -> None:
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if path.parent.stat().st_mode & 0o077 or path.is_symlink():
            raise ValueError("unsafe_config_path")
        fd, temp = tempfile.mkstemp(prefix=".egress-", dir=path.parent)
        try:
            os.fchmod(fd, 0o600)
            with os.fdopen(fd, "wb") as stream:
                stream.write(
                    value
                    if isinstance(value, bytes)
                    else json.dumps(value, separators=(",", ":")).encode()
                )
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temp, path)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)

    def read_config(self) -> tuple[dict[str, object], str]:
        path = Path(self.route.config_path)
        try:
            info = path.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
                raise ValueError("unsafe_config")
            raw = path.read_bytes()
            value = json.loads(raw)
        except FileNotFoundError:
            raw, value = b"", {}
        if not isinstance(value, dict):
            raise ValueError("invalid_config")
        return value, hashlib.sha256(raw).hexdigest()

    def write_forwarder(self, candidate: Candidate) -> bytes:
        staged = json.dumps(
            {
                "listen": "127.0.0.1",
                "port": self.route.forwarder_port,
                "protocol": "socks5",
                "host": candidate.host,
                "upstream_port": candidate.port,
                "username": candidate.username,
                "password": candidate.password,
            },
            separators=(",", ":"),
        ).encode()
        self.atomic_private(Path(self.route.config_path), staged)
        return staged

    async def forward_connection(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        try:
            version, count = await reader.readexactly(2)
            if version != 5 or not count:
                raise ValueError("socks_version")
            if 0 not in await reader.readexactly(count):
                writer.write(b"\x05\xff")
                await writer.drain()
                return
            writer.write(b"\x05\x00")
            await writer.drain()
            if await reader.readexactly(3) != b"\x05\x01\x00":
                raise ValueError("socks_connect")
            atyp = (await reader.readexactly(1))[0]
            if atyp == 1:
                host = str(ipaddress.ip_address(await reader.readexactly(4)))
            elif atyp == 3:
                host = (await reader.readexactly((await reader.readexactly(1))[0])).decode("ascii")
            elif atyp == 4:
                host = str(ipaddress.ip_address(await reader.readexactly(16)))
            else:
                raise ValueError("socks_address")
            port = int.from_bytes(await reader.readexactly(2), "big")
            current = self.read_config()[0]
            upstream_host = current.get("host")
            upstream_port = current.get("upstream_port")
            username = current.get("username")
            password = current.get("password")
            if not isinstance(upstream_host, str) or type(upstream_port) is not int:
                raise ValueError("forwarder_unconfigured")
            if f"{upstream_host}:{upstream_port}" not in self.route.allowed_upstreams:
                raise ValueError("upstream_not_authorized")
            upstream_reader, upstream_writer = await asyncio.wait_for(
                asyncio.open_connection(upstream_host, upstream_port), timeout=5
            )
            try:
                upstream_writer.write(b"\x05\x02\x00\x02")
                await upstream_writer.drain()
                methods = await asyncio.wait_for(upstream_reader.readexactly(2), timeout=5)
                method = methods[1]
                if method == 2:
                    if not isinstance(username, str) or not isinstance(password, str):
                        raise ValueError("upstream_auth_required")
                    user, secret = username.encode(), password.encode()
                    upstream_writer.write(
                        b"\x01" + bytes([len(user)]) + user + bytes([len(secret)]) + secret
                    )
                    await upstream_writer.drain()
                    if (await upstream_reader.readexactly(2))[1] != 0:
                        raise ValueError("upstream_auth_failed")
                elif method != 0:
                    raise ValueError("upstream_auth_unsupported")
                encoded = host.encode("ascii")
                upstream_writer.write(
                    b"\x05\x01\x00\x03" + bytes([len(encoded)]) + encoded + port.to_bytes(2, "big")
                )
                await upstream_writer.drain()
                reply = await asyncio.wait_for(upstream_reader.readexactly(4), timeout=5)
                if reply[1] != 0:
                    raise ValueError("upstream_connect_failed")
                await self._discard_bound_address(upstream_reader, reply[3])
                writer.write(b"\x05\x00\x00\x01\x00\x00\x00\x00\x00\x00")
                await writer.drain()
                await asyncio.gather(
                    self._pipe(reader, upstream_writer), self._pipe(upstream_reader, writer)
                )
            finally:
                upstream_writer.close()
                await upstream_writer.wait_closed()
        except (asyncio.IncompleteReadError, OSError, TimeoutError, ValueError):
            writer.write(b"\x05\x01\x00\x01\x00\x00\x00\x00\x00\x00")
            with contextlib.suppress(Exception):
                await writer.drain()
        finally:
            writer.close()
            await writer.wait_closed()

    @staticmethod
    async def _discard_bound_address(reader: asyncio.StreamReader, atyp: int) -> None:
        if atyp == 1:
            await reader.readexactly(4)
        elif atyp == 4:
            await reader.readexactly(16)
        elif atyp == 3:
            await reader.readexactly((await reader.readexactly(1))[0])
        else:
            raise ValueError("socks_bound_address")
        await reader.readexactly(2)

    @staticmethod
    async def _pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
        if writer.can_write_eof():
            writer.write_eof()

    async def preview(self, request: web.Request) -> web.Response:
        candidate = Candidate.model_validate(await request.json())
        if f"{candidate.host}:{candidate.port}" not in self.route.allowed_upstreams:
            raise web.HTTPForbidden(text="upstream_not_authorized")
        async with self.lock:
            current, fingerprint = self.read_config()
            token = secrets.token_urlsafe(32)
            self.pending[token] = (datetime.now(UTC) + timedelta(minutes=2), candidate, fingerprint)
            fields = {
                "host": candidate.host,
                "port": candidate.port,
                "username": "configured" if candidate.username else None,
                "password": "configured" if candidate.password else None,
            }
            previous = {
                "host": current.get("host"),
                "port": current.get("upstream_port"),
                "username": "configured" if current.get("username") else None,
                "password": "configured" if current.get("password") else None,
            }
            changes = [
                {"field": key, "before": previous.get(key), "after": value}
                for key, value in fields.items()
                if previous.get(key) != value
            ]
            return web.json_response(
                {"preview_token": token, "executable": True, "changes": changes}
            )

    def pending_candidate(self, token: object) -> tuple[str, Candidate, str]:
        item = self.pending.get(token) if isinstance(token, str) else None
        if item is None or item[0] < datetime.now(UTC):
            raise web.HTTPConflict(text="preview_expired")
        return str(token), item[1], item[2]

    async def route_probe(self) -> dict[str, object]:
        host = self.route.probe_origin_host
        args = [
            CURL,
            "-q",
            "--silent",
            "--fail",
            "--max-time",
            "12",
            "--connect-timeout",
            "4",
            "--socks5",
            f"127.0.0.1:{self.route.client_socks_port}",
            "--max-filesize",
            "128",
            "--resolve",
            f"{host}:443:{self.route.probe_origin_ip}",
            f"https://{host}/",
        ]
        try:
            proc = await asyncio.create_subprocess_exec(
                *args,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                env={"PATH": "/usr/bin:/bin", "HOME": "/nonexistent"},
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=14)
            text = stdout.decode("ascii").strip()
            observed = ipaddress.ip_address(text) if proc.returncode == 0 else None
            verified = observed is not None and str(observed) == self.route.expected_exit_ip
            return {
                "state": "verified" if verified else "failed",
                "exit_ip": str(observed) if observed else None,
                "expected_exit_ip": self.route.expected_exit_ip,
                "checked_at": datetime.now(UTC).isoformat(),
                "failure_code": None if verified else "route_probe_failed",
            }
        except (OSError, TimeoutError, ValueError):
            return {
                "state": "failed",
                "exit_ip": None,
                "expected_exit_ip": self.route.expected_exit_ip,
                "checked_at": datetime.now(UTC).isoformat(),
                "failure_code": "route_probe_failed",
            }

    def _restore_candidate(
        self, path: Path, staged: bytes, previous: bytes | None, *, retain: bool
    ) -> None:
        # No cancellation point between checking ownership and restoring the file.
        if path.is_symlink() or not path.is_file() or path.read_bytes() != staged:
            raise web.HTTPConflict(text="configuration_changed")
        if not retain:
            if previous is None:
                path.unlink()
            else:
                self.atomic_private(path, previous)

    async def _check_candidate(
        self, candidate: Candidate, *, retain_verified: bool
    ) -> dict[str, object]:
        # Caller holds the route lock across staging, verification and cleanup.
        path = Path(self.route.config_path)
        try:
            previous = await asyncio.to_thread(path.read_bytes)
        except FileNotFoundError:
            previous = None
        staged = self.write_forwarder(candidate)
        retain = False
        try:
            result = await self.route_probe()
            retain = retain_verified and result["state"] == "verified"
            return result
        finally:
            self._restore_candidate(path, staged, previous, retain=retain)

    async def probe_candidate(
        self, candidate: Candidate, expected_revision: str | None = None
    ) -> dict[str, object]:
        async with self.lock:
            _, revision = self.read_config()
            if expected_revision is not None and revision != expected_revision:
                raise web.HTTPConflict(text="configuration_changed")
            return await self._check_candidate(candidate, retain_verified=False)

    async def probe(self, request: web.Request) -> web.Response:
        body = await request.json()
        _, candidate, revision = self.pending_candidate(
            body.get("preview_token") if isinstance(body, dict) else None
        )
        return web.json_response(await self.probe_candidate(candidate, revision))

    async def apply(self, request: web.Request) -> web.Response:
        body = await request.json()
        async with self.lock:
            token, candidate, revision = self.pending_candidate(
                body.get("preview_token") if isinstance(body, dict) else None
            )
            self.pending.pop(token)
            _, current_revision = self.read_config()
            if current_revision != revision:
                raise web.HTTPConflict(text="configuration_changed")
            probe = await self._check_candidate(candidate, retain_verified=True)
            applied = probe["state"] == "verified"
            return web.json_response(
                {
                    "state": "applied" if applied else "failed",
                    "node_uuid": self.route.node_uuid,
                    "inbound_uuid": self.route.inbound_uuid,
                    "applied_at": datetime.now(UTC).isoformat() if applied else None,
                }
            )


def load_manifest(path: Path) -> Manifest:
    if path.is_symlink():
        raise ValueError("unsafe_manifest")
    info = path.stat(follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077:
        raise ValueError("unsafe_manifest")
    manifest = Manifest.model_validate(json.loads(path.read_text(encoding="utf-8")))
    for route in manifest.routes:
        socket = Path(route.socket_path)
        if socket.exists() and not stat.S_ISSOCK(socket.lstat().st_mode):
            raise ValueError("unsafe_socket")
    return manifest


async def serve(manifest: Manifest) -> None:
    runners = []
    for route in manifest.routes:
        path = Path(route.socket_path)
        await asyncio.to_thread(path.parent.mkdir, mode=0o755, parents=True, exist_ok=True)
        await asyncio.to_thread(path.unlink, missing_ok=True)
        app = web.Application(client_max_size=4096)
        executor = Executor(route)
        app.router.add_post("/v1/socks5/preview", executor.preview)
        app.router.add_post("/v1/socks5/probe", executor.probe)
        app.router.add_post("/v1/socks5/apply", executor.apply)
        runner = web.AppRunner(app, access_log=None)
        await runner.setup()
        await web.UnixSite(runner, str(path)).start()
        os.chmod(path, 0o660)
        forwarder = await asyncio.start_server(
            executor.forward_connection, "127.0.0.1", route.forwarder_port
        )
        runners.append((runner, path, forwarder))
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await stop.wait()
    for runner, path, forwarder in runners:
        forwarder.close()
        await forwarder.wait_closed()
        await runner.cleanup()
        await asyncio.to_thread(path.unlink, missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True, type=Path)
    args = parser.parse_args()
    asyncio.run(serve(load_manifest(args.manifest)))


if __name__ == "__main__":
    main()
