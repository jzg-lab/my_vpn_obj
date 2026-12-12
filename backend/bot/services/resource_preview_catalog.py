"""Project fresh inventory into draft inputs, never execution authorization."""

from datetime import UTC, datetime

from bot.app.web.admin_console_nodes_schemas import ConsoleNodeIdentityOut
from bot.app.web.admin_console_resource_schemas import (
    ConsoleResourceCatalogOut,
    ResourceCatalogInboundOut,
    ResourceCatalogProfileOut,
    ResourceHostPatch,
)
from bot.services.protocol_publication import protocol_options, protocol_type
from bot.services.resource_preview_panel import (
    PreviewInventory,
    PreviewNode,
    PreviewProfile,
    digest,
)
from bot.services.resource_preview_values import (
    group_values,
    host_values,
    node_values,
    topology_problems,
)


def _identity(node: PreviewNode) -> ConsoleNodeIdentityOut:
    try:
        address = ResourceHostPatch.public_endpoint(node.address) if node.address else None
    except ValueError:
        address = None
    return ConsoleNodeIdentityOut(
        id=str(node.uuid), name=node.name, address=address, country_code=None
    )


def _profile(profile: PreviewProfile) -> ResourceCatalogProfileOut:
    # Never forward raw config or arbitrary protocol strings to the browser.
    protocols: dict[str, str | None] = {}
    entries = profile.config.get("inbounds")
    if isinstance(entries, list):
        for entry in entries:
            if not isinstance(entry, dict) or not isinstance(tag := entry.get("tag"), str):
                continue
            protocol = entry.get("protocol")
            if tag in protocols or not isinstance(protocol, str):
                protocols[tag] = None
                continue
            protocol = protocol_type(entry) or protocol.lower()
            protocols[tag] = (
                protocol
                if protocol
                in {
                    "vless",
                    "vmess",
                    "hysteria",
                    "hysteria2",
                    "hy2",
                    "shadowsocks",
                    "trojan",
                    "wireguard",
                    "socks",
                    "http",
                    "tuic",
                }
                else None
            )
    return ResourceCatalogProfileOut(
        id=str(profile.uuid),
        name=profile.name,
        inbounds=[
            ResourceCatalogInboundOut(
                id=str(inbound.uuid),
                profile_id=str(inbound.profileUuid),
                tag=inbound.tag,
                protocol=protocols.get(inbound.tag),
            )
            for inbound in sorted(profile.inbounds, key=lambda item: item.uuid)
        ],
        node_ids=sorted({str(node.uuid) for node in profile.nodes}),
        config_digest=digest(profile.config),
    )


def build_resource_catalog(inventory: PreviewInventory) -> ConsoleResourceCatalogOut:
    blockers = {
        f"{source.source}_{source.availability}"
        for source in inventory.sources
        if source.availability != "available"
    }
    blockers.update(topology_problems(inventory))
    hosts = [
        host_values(host, blockers)
        for host in sorted(inventory.hosts.rows, key=lambda item: item.uuid)
    ]
    return ConsoleResourceCatalogOut(
        protocol_options=protocol_options(inventory),
        groups=[
            group_values(group)
            for group in sorted(inventory.groups.rows, key=lambda item: item.uuid)
        ],
        profiles=[
            _profile(profile)
            for profile in sorted(inventory.profiles.rows, key=lambda item: item.uuid)
        ],
        node_labels={str(node.uuid): _identity(node) for node in inventory.nodes.rows},
        nodes=[
            node_values(node) for node in sorted(inventory.nodes.rows, key=lambda item: item.uuid)
        ],
        hosts=hosts,
        sources=inventory.sources,
        coverage="partial" if blockers else "complete",
        blockers=sorted(blockers),
        draft_available=not blockers,
        observed_panel_version=inventory.version,
        observed_at=datetime.now(UTC),
    )
