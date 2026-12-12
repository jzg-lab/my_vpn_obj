"""Limited VLESS/Hysteria2 publication from active, unchanged panel inbounds."""

import re
from datetime import UTC, datetime
from typing import Literal

from bot.app.web.admin_console_resource_schemas import (
    ProtocolOptionOut,
    ResourceHostChange,
    ResourceHostCreate,
    ResourceValuesOut,
)
from bot.services.resource_preview_panel import (
    PreviewInventory,
    PreviewNode,
    PreviewProfile,
    digest,
)


def _version(node: PreviewNode, component: str) -> str | None:
    value = node.versions.get(component) if isinstance(node.versions, dict) else None
    if not isinstance(value, str) or not re.fullmatch(
        r"v?[0-9]{1,4}(?:\.[0-9]{1,4}){1,3}(?:-[a-z0-9.]{1,16})?", value
    ):
        return None
    return value


def _entry(profile: PreviewProfile, tag: str) -> dict[str, object] | None:
    entries = profile.config.get("inbounds")
    if not isinstance(entries, list):
        return None
    matching = [item for item in entries if isinstance(item, dict) and item.get("tag") == tag]
    return matching[0] if len(matching) == 1 else None


def protocol_type(entry: dict[str, object]) -> Literal["vless", "hy2"] | None:
    protocol = str(entry.get("protocol", "")).lower()
    if protocol == "vless":
        return "vless"
    if protocol not in {"hy2", "hysteria2", "hysteria"}:
        return None
    # In 3.4.5 the resolver emits version 2 for the hysteria protocol and transport.
    # An explicitly contradictory version must never be treated as an eligible inbound.
    settings = entry.get("settings", {})
    stream = entry.get("streamSettings", {})
    if not isinstance(stream, dict):
        return None
    transport = stream.get("hysteriaSettings", {})
    if any(
        not isinstance(value, dict) or value.get("version", 2) != 2
        for value in (settings, transport)
    ):
        return None
    return "hy2"


def protocol_options(inventory: PreviewInventory) -> list[ProtocolOptionOut]:
    options = []
    profiles = {profile.uuid: profile for profile in inventory.profiles.rows}
    for node in sorted(inventory.nodes.rows, key=lambda n: n.uuid):
        profile_id = node.configProfile.activeConfigProfileUuid
        profile = profiles.get(profile_id) if profile_id else None
        if not profile:
            continue
        active = {item.uuid for item in node.configProfile.activeInbounds}
        for inbound in sorted(profile.inbounds, key=lambda i: i.uuid):
            if inbound.uuid not in active or inbound.profileUuid != profile.uuid:
                continue
            entry = _entry(profile, inbound.tag)
            if not entry or not (protocol := protocol_type(entry)):
                continue
            stream = entry.get("streamSettings", {})
            if not isinstance(stream, dict):
                continue
            security: Literal["tls", "reality", "none", "unknown"] = "unknown"
            raw = stream.get("security", "none")
            if raw == "tls":
                security = "tls"
            elif raw == "reality":
                security = "reality"
            elif raw == "none":
                security = "none"
            blockers = []
            version = _version(node, "node")
            core = _version(node, "xray")
            if node.isDisabled or node.isConnected is not True or node.isConnecting is not False:
                blockers.append("protocol_node_offline")
            if not version or not core:
                blockers.append("protocol_version_unknown")
            network = stream.get("network", "tcp")
            if protocol == "vless" and network not in (
                "tcp",
                "raw",
                "ws",
                "httpupgrade",
                "grpc",
                "xhttp",
                "splithttp",
                "http",
                "h2",
            ):
                blockers.append("protocol_transport")
            if protocol == "hy2" and network != "hysteria":
                blockers.append("protocol_transport")
            if security == "unknown" or (protocol == "hy2" and security != "tls"):
                blockers.append("protocol_security")
            groups = sorted(
                str(g.uuid)
                for g in inventory.groups.rows
                if any(ref.uuid == inbound.uuid for ref in g.inbounds)
            )
            if not groups:
                blockers.append("protocol_group_missing")
            hosts = sorted(
                str(h.uuid)
                for h in inventory.hosts.rows
                if h.inbound.configProfileInboundUuid == inbound.uuid
                and h.inbound.configProfileUuid == profile.uuid
                and (not h.nodes or node.uuid in h.nodes)
            )
            shared = sorted(str(n.uuid) for n in profile.nodes if n.uuid != node.uuid)
            options.append(
                ProtocolOptionOut(
                    node_id=str(node.uuid),
                    profile_id=str(profile.uuid),
                    inbound_id=str(inbound.uuid),
                    protocol=protocol,
                    transport="udp" if protocol == "hy2" else "tcp",
                    security=security,
                    node_version=version,
                    core_version=core,
                    shared_node_ids=shared,
                    group_ids=groups,
                    host_ids=hosts,
                    blockers=blockers,
                    option_digest=digest(
                        [
                            str(node.uuid),
                            str(inbound.uuid),
                            str(profile.uuid),
                            profile.config,
                            version,
                            core,
                            groups,
                            shared,
                            [
                                (host_id, inventory.hosts.host_digests.get(host_id))
                                for host_id in hosts
                            ],
                        ]
                    ),
                )
            )
    return options


def publication_blockers(
    inventory: PreviewInventory,
    change: ResourceHostCreate | ResourceHostChange,
    current: ResourceValuesOut | None,
    proposed: ResourceValuesOut | None,
) -> set[str]:
    evidence = change.publication
    if not evidence:
        return set()
    if not proposed or len(proposed.inbound_ids) != 1:
        return {"protocol_changed"}
    option = next(
        (
            item
            for item in protocol_options(inventory)
            if item.node_id == str(evidence.node_id)
            and item.inbound_id == proposed.inbound_ids[0]
            and item.profile_id == proposed.profile_id
        ),
        None,
    )
    if (
        not option
        or option.protocol != evidence.protocol
        or option.option_digest != evidence.option_digest
    ):
        return {"protocol_changed"}
    issues = set(option.blockers)
    group = str(evidence.group_id)
    if group not in option.group_ids:
        issues.add("protocol_group_missing")
    if not evidence.transport_confirmed or option.transport != evidence.transport:
        issues.add("protocol_transport")
    if option.security == "tls" and (
        evidence.certificate_expires_at is None
        or evidence.certificate_expires_at <= datetime.now(UTC)
    ):
        issues.add("protocol_certificate")
    if proposed.is_hidden or proposed.is_disabled:
        issues.add("protocol_hidden")
    if isinstance(change, ResourceHostCreate):
        if (
            proposed.node_ids != [option.node_id]
            or proposed.group_mode != "ALLOW_ONLY"
            or proposed.group_ids != [group]
        ):
            issues.add("protocol_scope")
        label = "HY2" if option.protocol == "hy2" else "VLESS"
        if (
            not re.fullmatch(rf"{label} - [A-Za-z][A-Za-z .,'()\-]{{0,88}}", change.name)
            or change.name != change.name.strip()
        ):
            issues.add("protocol_region_hint")
        if option.host_ids or any(
            h.remark.strip().casefold() == change.name.strip().casefold()
            or (
                h.address.casefold() == change.address.casefold()
                and h.port == change.port
                and h.inbound.configProfileInboundUuid == change.inbound_id
            )
            for h in inventory.hosts.rows
        ):
            issues.add("protocol_duplicate")
    elif current:
        if current.node_ids != [option.node_id]:
            issues.add("protocol_shared_host")
        if (
            current.id not in option.host_ids
            or change.patch.model_fields_set != {"group_mode", "group_ids"}
            or proposed.group_mode != current.group_mode
        ):
            issues.add("protocol_scope")
        previous = set(current.group_ids)
        target = previous | {group} if current.group_mode == "ALLOW_ONLY" else previous - {group}
        if set(proposed.group_ids) != target or target == previous:
            issues.add("protocol_scope")
    return issues
