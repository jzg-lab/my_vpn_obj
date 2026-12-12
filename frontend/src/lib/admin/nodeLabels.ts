import { consoleNodeCountryLabel } from "./consoleNodeMetadata";
import type { ResourceCatalog } from "./consoleResources";

type NodeLabel = {
  name: string;
  display_name?: string | null;
  region?: string | null;
  provider?: string | null;
  country_code?: string | null;
};
type Inbound = ResourceCatalog["profiles"][number]["inbounds"][number];

export function adminNodeName(node: NodeLabel) {
  const country = consoleNodeCountryLabel(node.country_code ?? null);
  const area = node.region?.trim();
  const location = area
    ? [country?.split(" ")[0], area].filter(Boolean).join(" ")
    : country?.replace(/ \([A-Z]{2}\)$/, "");
  return [location, node.provider?.trim(), node.display_name?.trim() || node.name]
    .filter(Boolean)
    .join(" · ");
}

export function inboundProtocol(inbound: Pick<Inbound, "protocol" | "tag">) {
  const tag = inbound.tag.split(/[-_ .]/)[0].toLowerCase();
  const protocol = inbound.protocol || tag;
  switch (protocol) {
    case "hy2":
    case "hysteria2":
      return "HY2";
    case "hysteria":
      return tag === "hy2" || tag === "hysteria2" ? "HY2" : "Hysteria";
    case "shadowsocks":
      return "Shadowsocks";
    case "vless":
    case "vmess":
    case "trojan":
    case "wireguard":
    case "tuic":
    case "socks":
    case "http":
      return protocol.toUpperCase();
    default:
      return inbound.tag;
  }
}

export function catalogNodeLabel(
  catalog: ResourceCatalog,
  node: ResourceCatalog["nodes"][number],
  inbound?: Inbound
) {
  const identity = node.id ? catalog.node_labels?.[node.id] : undefined;
  const name = adminNodeName(identity ?? node);
  return {
    title: inbound ? [name, inboundProtocol(inbound)].join(" · ") : name,
    address: identity?.address ?? node.address,
  };
}

export function groupEntryLabels(catalog: ResourceCatalog, unassigned: string) {
  const entries = catalog.profiles.flatMap((profile) =>
    profile.inbounds.map((inbound) => {
      const lines = catalog.nodes
        .filter((node) => node.profile_id === profile.id && node.inbound_ids.includes(inbound.id))
        .map((node) => catalogNodeLabel(catalog, node, inbound));
      const assigned = lines.length > 0;
      if (!assigned)
        lines.push({ title: unassigned + " · " + inboundProtocol(inbound), address: null });
      const names = lines
        .map((line) => [line.title, line.address].filter(Boolean).join(" · "))
        .join(" / ");
      return {
        id: inbound.id,
        tag: inbound.tag,
        lines,
        assigned,
        names,
        detail: [inbound.tag, profile.name].join(" · "),
      };
    })
  );
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { names, detail } of entries) {
    for (const key of [names, names + " / " + detail]) {
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
    }
  }
  return entries.map(({ id, tag, lines, assigned, names, detail }) => ({
    tag,
    id,
    lines,
    names,
    detail: duplicates.has(names + " / " + detail) ? detail + " · " + id : detail,
    showDetail: !assigned || duplicates.has(names),
  }));
}
