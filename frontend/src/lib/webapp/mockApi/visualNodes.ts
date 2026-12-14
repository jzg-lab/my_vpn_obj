// Additional isolated rows exercise the multi-node preview and relationship graph.
import {
  consoleNodeFixture,
  consoleNodeTrafficFixture,
  consoleNodeDetailFixture,
} from "$lib/admin/consoleNodesFixtures";
import type {
  ConsoleNode,
  ConsoleNodesPage,
  ConsoleNodeTraffic,
} from "$lib/admin/consoleNodesTypes";
import type { CatalogResource } from "$lib/admin/consoleResources";
import type { ResourceCatalog } from "../../../admin/sections/nodes/resourceDraftPreview";
import { GIB } from "$lib/admin/servicePlans";

const hk = consoleNodeFixture;
const jpGroup = { id: "40000000-0000-0000-0000-000000000002", name: "Shared JP" };
const jpInbound = "30000000-0000-0000-0000-000000000002";
const nodes: ConsoleNode[] = [hk, hk, hk].map((sample, i) => ({
  ...sample,
  id: sample.id.slice(0, -1) + (i + 1),
  name: ["hk-edge-04", "hk-edge-05", "jp-std-01"][i],
  address: "192.0.2." + [10, 11, 21][i],
  country_ip: "192.0.2." + [10, 11, 21][i],
  country_code: i === 2 ? "JP" : "HK",
  status: i === 0 ? "unknown" : "online",
  groups: i === 2 ? [jpGroup] : hk.groups,
  inbound_ids: i === 2 ? [jpInbound] : hk.inbound_ids,
  is_disabled: false,
  is_connecting: false,
  window_traffic_bytes: Math.round([32.2, 19.8, 26.4][i] * GIB),
  window_traffic_quality: "reported",
  system: hk.system
    ? { ...hk.system, memory_total_bytes: 8 * GIB, memory_used_bytes: [3, 5, 2][i] * GIB }
    : undefined,
}));

export function visualNodeResponse(route: string, url: URL, page: number, page_size: number) {
  const preset = url.searchParams.get("traffic_window") || "today";
  const days = preset === "30d" ? 30 : preset === "7d" ? 7 : 1;
  const start = new Date(consoleNodeTrafficFixture.start_at);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const traffic: ConsoleNodeTraffic = {
    ...consoleNodeTrafficFixture,
    preset: days === 30 ? "30d" : days === 7 ? "7d" : "today",
    start_at: start.toISOString(),
    start_date: start.toISOString().slice(0, 10),
    availability: "available",
    inventory_nodes: nodes.length,
    matched_nodes: nodes.length,
  };
  const list = nodes.map((node) => ({
    ...node,
    window_traffic_bytes: (node.window_traffic_bytes ?? 0) * days,
  }));
  if (route === "/admin/console/nodes") {
    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const status = url.searchParams.get("status") || "all";
    const filtered = list.filter(
      (n) =>
        (status === "all" || status === n.status) &&
        [n.name, n.id, n.address, n.country_code].some((text) => text?.toLowerCase().includes(q))
    );
    const result: ConsoleNodesPage = {
      nodes: filtered.slice(page * page_size, (page + 1) * page_size),
      traffic,
      total: filtered.length,
      page,
      page_size,
      coverage: "partial",
      sources: consoleNodeDetailFixture.sources,
      cache_ttl_seconds: 30,
    };
    return { ok: true, ...result };
  }
  const node = list.find((n) => route === "/admin/console/nodes/" + n.id);
  if (node)
    return {
      ok: true,
      ...consoleNodeDetailFixture,
      node,
      groups: node.groups,
      traffic,
      services: [],
      hosts: [],
    };
}

export function visualCatalog(
  catalog: ResourceCatalog & {
    nodes: CatalogResource[];
    groups: CatalogResource[];
    hosts: CatalogResource[];
  }
) {
  const origin = catalog.nodes[0];
  const host = catalog.hosts[0];
  const profile = catalog.profiles[0];
  profile.node_ids = nodes.map((node) => node.id);
  catalog.nodes = nodes.map((node) => ({
    ...origin,
    id: node.id,
    name: node.name,
    address: node.address,
    inbound_ids: node.inbound_ids,
  }));
  catalog.groups[0].is_disabled = false;
  catalog.groups[1] = { ...catalog.groups[1], ...jpGroup, is_disabled: false };
  catalog.hosts = ["HK Lite Line", "HK Relay 02", "Tokyo Standard"].map((name, i) => ({
    ...host,
    name,
    id: host.id.slice(0, -1) + (i + 1),
    address: ["hk.example.test", "hk-02.example.test", "jp.example.test"][i],
    inbound_ids: nodes[i].inbound_ids,
    node_ids: [nodes[i].id],
  }));
  return catalog;
}
