"""On-demand service scope and subscription check. No traffic samples or remote edits."""

from collections import defaultdict
from datetime import UTC, datetime
from urllib.parse import unquote, urlsplit
from uuid import UUID

from bot.app.web.admin_console_resource_schemas import ConsoleResourceCatalogOut
from bot.app.web.admin_service_publication_schemas import (
    ConsoleServicePublicationOut,
    SubscriptionLinesOut,
)
from bot.services.panel_api_compat import numeric_panel_user_id
from bot.services.panel_api_contracts import PanelApiOperation
from bot.services.panel_api_service import PanelApiService
from bot.services.resource_preview_catalog import build_resource_catalog
from bot.services.resource_preview_panel import read_preview_inventory
from bot.services.service_operation_errors import safe_service_error
from bot.services.service_panel_state import matches_service_terms, owns_identity
from bot.services.user_service_access import service_status
from config.service_periods import as_utc
from config.service_plans import ServicePlanTerms
from db.dal.admin_console_nodes_dal import ServiceResourceRow, service_group_ids
from db.service_models import ServicePlan

_SCHEMES = {"vless": "vless", "hysteria2": "hy2", "hy2": "hy2"}
type Endpoint = tuple[str, str, int]


def project_lines(catalog: ConsoleResourceCatalogOut, links: list[str]) -> SubscriptionLinesOut:
    """Compare only unambiguous endpoints. Never follow links or return link components."""
    protocols = {item.id: item.protocol for p in catalog.profiles for item in p.inbounds}
    candidates: dict[Endpoint, list[tuple[str, str]]] = defaultdict(list)
    for host in catalog.hosts:
        if not host.id or not host.address or not host.port or len(host.inbound_ids) != 1:
            continue
        scheme = _SCHEMES.get(protocols.get(host.inbound_ids[0]) or "")
        if scheme:
            candidates[scheme, host.address.strip("[]").casefold(), host.port].append(
                (host.id, host.name)
            )
    matched = set()
    renamed = set()
    duplicates = 0
    unknown = 0
    for link in links:
        try:
            url = urlsplit(link)
            key = (_SCHEMES.get(url.scheme, ""), (url.hostname or "").casefold(), url.port or 0)
            choices = candidates.get(key, [])
            if not url.username or len(choices) != 1:
                unknown += 1
                continue
            host_id, remark = choices[0]
            if host_id in matched:
                duplicates += 1
            matched.add(host_id)
            if unquote(url.fragment) != remark:
                renamed.add(host_id)
        except (ValueError, UnicodeError):
            unknown += 1
    return SubscriptionLinesOut(
        availability="available",
        observed_at=datetime.now(UTC),
        total=len(links),
        matched_host_ids=sorted(matched),
        renamed_host_ids=sorted(renamed),
        unclassified=unknown,
        duplicates=duplicates,
    )


async def _subscription(
    panel: PanelApiService, remote: dict[str, object], catalog: ConsoleResourceCatalogOut
) -> SubscriptionLinesOut:
    unavailable = SubscriptionLinesOut(availability="unavailable")
    user_id = numeric_panel_user_id(remote.get("uuid"))
    if catalog.observed_panel_version != "3.4.5" or user_id is None:
        return SubscriptionLinesOut(availability="unsupported")
    short_id = remote.get("shortUuid")
    if not isinstance(short_id, str) or not short_id.strip():
        return unavailable
    try:
        result = await panel._request(
            "GET",
            f"/subscriptions/by-id/{user_id}",
            operation=PanelApiOperation.SUBSCRIPTION_BY_ID,
            log_full_response=False,
        )
    except Exception:
        return unavailable
    if not result or result.get("error"):
        if result and result.get("status_code") in (401, 403):
            return SubscriptionLinesOut(availability="denied")
        return unavailable
    body = result.get("response")
    if not isinstance(body, dict) or body.get("isFound") is not True:
        return unavailable
    user = body.get("user")
    if (
        not isinstance(user, dict)
        or user.get("username") != remote.get("username")
        or user.get("shortUuid") != short_id
    ):
        return SubscriptionLinesOut(availability="conflict")
    if user.get("isActive") is not True or user.get("userStatus") != "ACTIVE":
        return SubscriptionLinesOut(availability="restricted")
    links = body.get("links")
    if not isinstance(links, list) or not all(isinstance(item, str) for item in links):
        return unavailable
    return project_lines(catalog, links)


def _scope(value: object) -> list[str] | None:
    if not isinstance(value, list):
        return None
    ids = []
    for raw in value:
        ref = raw.get("uuid") if isinstance(raw, dict) else raw
        if not isinstance(ref, str):
            return None
        try:
            ids.append(str(UUID(ref)))
        except ValueError:
            return None
    return sorted(ids) if len(ids) == len(set(ids)) else None


def publication_context(row: ServiceResourceRow, plan: ServicePlan | None) -> tuple[object, ...]:
    """Discard a read if local rights or the connection changed during panel requests."""
    service, connection, resource, user = row
    return (
        service.user_id,
        service.revision,
        service.plan_id,
        service.plan_revision,
        service_status(service, connection, resource, banned=bool(user and user.is_banned)),
        (plan.id, plan.revision) if plan else None,
        (resource.id, resource.revision) if resource else None,
        (
            connection.panel_user_uuid,
            connection.username,
            connection.state,
            connection.replacement_order_id,
            connection.sync_pending,
            connection.sync_error,
            connection.sync_confirmed_at,
        )
        if connection
        else None,
    )


async def service_publication(
    row: ServiceResourceRow, plan: ServicePlan | None, panel: PanelApiService | None
) -> ConsoleServicePublicationOut:
    service, connection, resource, user = row
    terms = ServicePlanTerms.model_validate(service.terms)
    template = ServicePlanTerms.model_validate(plan.terms) if plan else None
    groups = sorted(service_group_ids(service, resource))
    status = service_status(service, connection, resource, banned=bool(user and user.is_banned))
    inventory = await read_preview_inventory(panel)
    catalog = build_resource_catalog(inventory)
    report = ConsoleServicePublicationOut(
        service_id=service.id,
        service_revision=service.revision,
        status=status,
        resource_type=terms.resource_type,
        plan_id=service.plan_id,
        plan_name=template.name if template else None,
        plan_revision=plan.revision if plan else None,
        purchase_revision=service.plan_revision,
        plan_group_ids=sorted(str(group) for group in template.squad_uuids)
        if template and template.resource_type == terms.resource_type == "shared"
        else None,
        configured_group_ids=groups,
        identity="not_prepared",
        sync_pending=bool(connection and connection.sync_pending),
        sync_error=safe_service_error(connection.sync_error) if connection else None,
        sync_confirmed_at=as_utc(connection.sync_confirmed_at)
        if connection and connection.sync_confirmed_at
        else None,
        last_usage_sync_at=as_utc(service.last_usage_sync_at)
        if service.last_usage_sync_at
        else None,
        used_bytes=service.used_bytes,
        quota_bytes=service.quota_bytes,
        expires_at=as_utc(service.expires_at),
        observed_at=datetime.now(UTC),
        catalog=catalog,
        subscription=SubscriptionLinesOut(),
    )
    if not user or (connection and connection.state == "revoked"):
        report.identity = "revoked"
        return report
    if not connection or not connection.panel_user_uuid:
        return report
    report.identity = "unavailable"
    if not panel:
        return report
    try:
        lookup = await panel.get_user_by_uuid_lookup(connection.panel_user_uuid, log_response=False)
    except Exception:
        return report
    remote = lookup.get("user") if lookup.get("ok") is True else None
    if not isinstance(remote, dict):
        if lookup.get("not_found") is True:
            report.identity = "missing"
        return report
    if not owns_identity(remote, connection) or (
        "id" in remote
        and numeric_panel_user_id(remote["id"]) != numeric_panel_user_id(remote["uuid"])
    ):
        report.identity = "conflict"
        return report
    report.identity = "confirmed"
    report.observed_at = datetime.now(UTC)
    report.observed_group_ids = _scope(remote.get("activeInternalSquads"))
    state = remote.get("status")
    if state in ("ACTIVE", "DISABLED", "EXPIRED", "LIMITED"):
        report.remote_status = state
    if groups and report.observed_group_ids is not None:
        report.terms_match = matches_service_terms(remote, service, groups, connection=connection)
    if status != "active" or state in ("DISABLED", "EXPIRED", "LIMITED") or not groups:
        report.subscription.availability = "restricted"
    elif state != "ACTIVE" or report.observed_group_ids is None or catalog.coverage != "complete":
        report.subscription.availability = "unavailable"
    else:
        report.subscription = await _subscription(panel, remote, catalog)
    return report
