from datetime import datetime
from ipaddress import ip_address
from typing import Literal
from uuid import UUID

from pydantic import ConfigDict, Field, field_validator

from bot.app.web.http_contracts import HttpBodyModel, HttpResponseModel


class ConsoleEgressRouteBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    node_uuid: UUID
    inbound_uuid: UUID


class ConsoleEgressPreviewBody(ConsoleEgressRouteBody):
    host: str = Field(min_length=1, max_length=253)
    port: int = Field(strict=True, ge=1, le=65535)
    username: str | None = Field(default=None, max_length=255)
    password: str | None = Field(default=None, max_length=255)

    @field_validator("host")
    @classmethod
    def host_only(cls, value: str) -> str:
        if any(char in value for char in "/\\@?#") or any(ord(c) < 33 for c in value):
            raise ValueError("invalid_proxy_host")
        if value.startswith("[") and value.endswith("]"):
            value = value[1:-1]
        try:
            ip_address(value)
        except ValueError:
            labels = value.rstrip(".").split(".")
            if (
                not value.isascii()
                or not value
                or any(
                    not label
                    or len(label) > 63
                    or label.startswith("-")
                    or label.endswith("-")
                    or not all(char.isalnum() or char == "-" for char in label)
                    for label in labels
                )
            ):
                raise ValueError("invalid_proxy_host") from None
        return value

    @field_validator("username", "password")
    @classmethod
    def valid_credential(cls, value: str | None) -> str | None:
        if value is not None and (
            not value or any(ord(char) < 32 or ord(char) == 127 for char in value)
        ):
            raise ValueError("invalid_proxy_credentials")
        return value


class ConsoleEgressCapabilityOut(HttpResponseModel):
    state: Literal["ready", "unavailable"]
    reason_code: Literal["available", "executor_not_provisioned", "route_not_authorized"]


class ConsoleEgressChangeOut(HttpResponseModel):
    field: Literal["host", "port", "username", "password"]
    before: str | int | None
    after: str | int | None


class ConsoleEgressPreviewOut(HttpResponseModel):
    preview_token: str
    executable: bool
    state: Literal["ready", "unavailable"]
    node_uuid: UUID
    inbound_uuid: UUID
    expected_exit_ip: str
    changes: list[ConsoleEgressChangeOut]


class ConsoleEgressTokenBody(ConsoleEgressRouteBody):
    preview_token: str = Field(min_length=32, max_length=256, pattern=r"^[A-Za-z0-9_-]+$")


class ConsoleEgressProbeOut(HttpResponseModel):
    state: Literal["verified", "failed"]
    exit_ip: str | None
    expected_exit_ip: str
    checked_at: datetime
    failure_code: str | None


class ConsoleEgressApplyOut(HttpResponseModel):
    state: Literal["applied", "failed"]
    node_uuid: UUID
    inbound_uuid: UUID
    applied_at: datetime | None


class ConsoleEgressDeleteOut(HttpResponseModel):
    node_uuid: UUID
    inbound_uuid: UUID
    deleted: Literal[True]
