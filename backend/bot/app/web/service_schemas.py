"""Typed contracts for the project's unified plans and independent services."""

from datetime import UTC, datetime
from decimal import Decimal
from ipaddress import IPv4Address, IPv6Address
from typing import Literal
from uuid import UUID

from pydantic import ConfigDict, Field, StrictBool, field_validator

from bot.app.web.http_contracts import HttpBodyModel, HttpResponseModel
from bot.services.service_operation_errors import safe_service_error
from bot.services.user_service_access import service_status
from config.service_changes import ServiceChange
from config.service_periods import as_utc
from config.service_plans import ServicePlanTerms
from db.dal.service_periods_dal import cycle_due
from db.dal.service_plan_impact import QuotaImpactRow
from db.service_models import (
    AccountAccessSync,
    DedicatedExit,
    ServiceConnection,
    ServiceOrder,
    ServicePlan,
    UserService,
)


class AccountAccessSyncOut(HttpResponseModel):
    pending: bool
    last_error: str | None
    attempted_at: datetime | None

    @classmethod
    def from_job(cls, job: AccountAccessSync | None) -> "AccountAccessSyncOut":
        return cls(
            pending=bool(job and job.pending),
            last_error=job.last_error if job else None,
            attempted_at=as_utc(job.attempted_at) if job and job.attempted_at else None,
        )


class ServicePlanBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid")
    terms: ServicePlanTerms
    enabled: StrictBool

    @field_validator("terms")
    @classmethod
    def require_shared_groups(cls, terms: ServicePlanTerms) -> ServicePlanTerms:
        if terms.resource_type == "shared" and not terms.squad_uuids:
            raise ValueError("shared_plan_requires_squads_only")
        return terms


class ServicePlanUpdateBody(ServicePlanBody):
    impact_signature: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    expected_revision: int = Field(gt=0, strict=True)
    quota_change_reason: str | None = Field(default=None, min_length=1, max_length=1000)


class PlanImpactBody(HttpBodyModel):
    squad_uuids: list[UUID] | None = Field(default=None, min_length=1, max_length=100)
    quota_bytes: int = Field(gt=0, le=2**53 - 1, strict=True)


class PlanImpactOut(HttpResponseModel):
    services: list[QuotaImpactRow]
    signature: str


class ServicePlanLifecycleBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(gt=0, strict=True)
    action: Literal["archive", "restore", "delete"]


class ServicePlanLifecycleOut(HttpResponseModel):
    action: Literal["archive", "restore", "delete"]


class ServiceActivationBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int = Field(ge=-(2**53 - 1), le=2**53 - 1, strict=True)
    plan_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    expected_revision: int = Field(gt=0, strict=True)
    idempotency_key: str = Field(min_length=1, max_length=128)
    renew_service_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    exit_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")


class DedicatedExitBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    label: str = Field(min_length=1, max_length=160)
    ip_address: IPv4Address | IPv6Address
    resource_pool: str = Field(min_length=1, max_length=120)
    squad_uuid: UUID

    @field_validator("ip_address")
    @classmethod
    def normalize_ip(cls, value: IPv4Address | IPv6Address) -> IPv4Address | IPv6Address:
        if isinstance(value, IPv6Address) and value.ipv4_mapped is not None:
            return value.ipv4_mapped
        return value


class ServiceChangeBody(HttpBodyModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    user_id: int = Field(ge=-(2**53 - 1), le=2**53 - 1, strict=True)
    expected_revision: int = Field(gt=0, strict=True)
    idempotency_key: str = Field(min_length=1, max_length=128)
    change: ServiceChange


class ServicePlanOut(HttpResponseModel):
    id: str
    revision: int
    terms: ServicePlanTerms
    enabled: bool
    updated_at: datetime

    @classmethod
    def from_orm_plan(cls, plan: ServicePlan) -> "ServicePlanOut":
        return cls(
            id=plan.id,
            revision=plan.revision,
            terms=ServicePlanTerms.model_validate(plan.terms),
            enabled=plan.enabled,
            updated_at=as_utc(plan.updated_at),
        )


class ServiceCatalogPlanOut(HttpResponseModel):
    """用户可见的服务条款；不公开面板节点组和资源库存。"""

    id: str
    name: str
    description: str
    resource_type: Literal["shared", "dedicated"]
    traffic_rule: Literal["total", "monthly"]
    quota_bytes: int
    validity_days: int
    price: Decimal
    currency: str

    @classmethod
    def from_orm_plan(cls, plan: ServicePlan) -> "ServiceCatalogPlanOut":
        terms = ServicePlanTerms.model_validate(plan.terms)
        return cls(
            id=plan.id,
            name=terms.name,
            description=terms.description,
            resource_type=terms.resource_type,
            traffic_rule=terms.traffic_rule,
            quota_bytes=terms.quota_bytes,
            validity_days=terms.validity_days,
            price=terms.price,
            currency=terms.currency,
        )


class UserServiceOut(HttpResponseModel):
    id: str
    revision: int
    desired_status: str
    sync_pending: bool
    sync_error: str | None
    sync_confirmed_at: datetime | None
    replacement_order_id: str | None = None
    user_id: int | None
    plan_id: str
    plan_revision: int
    name: str
    description: str
    resource_type: Literal["shared", "dedicated"]
    traffic_rule: Literal["total", "monthly"]
    quota_bytes: int
    used_bytes: int
    starts_at: datetime
    expires_at: datetime
    cycle_started_at: datetime | None
    cycle_ends_at: datetime | None
    last_usage_sync_at: datetime | None
    usage_error: str | None
    usage_total_bytes: int | None = None
    cycle_pending: bool = False
    status: str
    connection_state: str
    delete_pending: bool = False
    automatic_delivery: bool | None = None
    preparation_error: str | None = None
    exit_ip: str | None
    exit_verified: bool

    @classmethod
    def from_orm_service(
        cls,
        service: UserService,
        connection: ServiceConnection | None,
        resource: DedicatedExit | None,
        *,
        banned: bool = False,
    ) -> "UserServiceOut":
        terms = ServicePlanTerms.model_validate(service.terms)
        state = connection.state if connection is not None else "pending"
        status = service_status(service, connection, resource, banned=banned)
        return cls(
            id=service.id,
            revision=service.revision,
            desired_status=service.desired_status,
            sync_pending=bool(connection and connection.sync_pending),
            sync_error=connection.sync_error if connection else None,
            replacement_order_id=connection.replacement_order_id if connection else None,
            sync_confirmed_at=(
                as_utc(connection.sync_confirmed_at)
                if connection and connection.sync_confirmed_at
                else None
            ),
            user_id=service.user_id,
            plan_id=service.plan_id,
            plan_revision=service.plan_revision,
            name=terms.name,
            description=terms.description,
            resource_type=terms.resource_type,
            traffic_rule=terms.traffic_rule,
            quota_bytes=service.quota_bytes,
            used_bytes=service.used_bytes,
            starts_at=as_utc(service.starts_at),
            expires_at=as_utc(service.expires_at),
            cycle_started_at=as_utc(service.cycle_started_at) if service.cycle_started_at else None,
            cycle_ends_at=as_utc(service.cycle_ends_at) if service.cycle_ends_at else None,
            last_usage_sync_at=(
                as_utc(service.last_usage_sync_at) if service.last_usage_sync_at else None
            ),
            status=status,
            usage_error=connection.usage_error if connection else None,
            usage_total_bytes=connection.usage_total_bytes if connection else None,
            cycle_pending=bool(connection and connection.cycle_cutover_bytes is not None)
            or cycle_due(service, datetime.now(UTC)),
            connection_state=state,
            delete_pending=bool(connection and connection.delete_requested_at is not None),
            automatic_delivery=bool(connection and connection.automatic_delivery),
            preparation_error=safe_service_error(connection.last_error) if connection else None,
            exit_ip=resource.ip_address if resource else None,
            exit_verified=resource is not None and resource.verified_at is not None,
        )


class ServiceOrderOut(HttpResponseModel):
    id: str
    user_id: int | None
    service_id: str
    actor_id: int
    kind: str
    snapshot: dict[str, object]
    created_at: datetime

    @classmethod
    def from_orm_order(cls, order: ServiceOrder) -> "ServiceOrderOut":
        return cls(
            id=order.id,
            user_id=order.user_id,
            service_id=order.service_id,
            actor_id=order.actor_id,
            kind=order.kind,
            snapshot=order.snapshot,
            created_at=as_utc(order.created_at),
        )


class DedicatedExitOut(HttpResponseModel):
    id: str
    revision: int
    label: str
    ip_address: str
    resource_pool: str
    squad_uuid: str
    service_id: str | None
    hold_order_id: str | None = None
    hold_service_id: str | None = None
    reclaim_pending: bool = False
    verified_at: datetime | None
    enabled: bool

    @classmethod
    def from_orm_exit(
        cls, resource: DedicatedExit, *, hold_service_id: str | None = None
    ) -> "DedicatedExitOut":
        return cls(
            id=resource.id,
            revision=resource.revision,
            label=resource.label,
            ip_address=resource.ip_address,
            resource_pool=resource.resource_pool,
            squad_uuid=resource.squad_uuid,
            service_id=resource.service_id,
            hold_order_id=resource.hold_order_id,
            hold_service_id=hold_service_id,
            reclaim_pending=resource.reclaim_pending_since is not None,
            verified_at=as_utc(resource.verified_at) if resource.verified_at else None,
            enabled=resource.enabled,
        )
