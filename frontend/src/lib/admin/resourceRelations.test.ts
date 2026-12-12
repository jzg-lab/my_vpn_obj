import { describe, expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "$lib/webapp/mockApi/consoleResourcePreview";
import { resourceRelations, publicationChanges, servicePublication } from "./resourceRelations";

describe("configured resource relationships", () => {
  it("matches stable inbound IDs instead of equal group names or shared profiles", () => {
    const catalog = consoleResourceCatalogFixture();
    const first = resourceRelations(catalog, catalog.groups[0]);
    const second = resourceRelations(catalog, catalog.groups[1]);
    expect(first.complete).toBe(true);
    expect(first.nodes.map((node) => node.id)).toEqual([catalog.nodes[0].id]);
    expect(first.peers.map((host) => host.id)).toEqual([catalog.hosts[0].id]);
    expect(second.branches[0].inbound?.tag).toBe("vless-alt");
    expect(second.nodes).toEqual([]);
    expect(second.peers).toEqual([]);
  });
  it("respects host node restrictions and group include/exclude rules", () => {
    const catalog = consoleResourceCatalogFixture();
    catalog.nodes.push({ ...catalog.nodes[0], id: "second-node" });
    const host = catalog.hosts[0];
    expect(resourceRelations(catalog, host).nodes).toHaveLength(1);
    host.node_ids = [];
    expect(resourceRelations(catalog, host).nodes).toHaveLength(2);
    host.group_mode = "ALLOW_ONLY";
    host.group_ids = [catalog.groups[1].id];
    expect(resourceRelations(catalog, host).peers).toEqual([]);
    expect(resourceRelations(catalog, catalog.groups[0]).peers).toEqual([]);
    host.group_ids = [catalog.groups[0].id];
    expect(resourceRelations(catalog, host).peers).toEqual([catalog.groups[0]]);
    host.group_mode = "EXCLUDE";
    expect(resourceRelations(catalog, host).peers).toEqual([]);
  });
  it("retains missing inbound references and marks incomplete observations", () => {
    const catalog = consoleResourceCatalogFixture();
    catalog.groups[0].inbound_ids = [...catalog.groups[0].inbound_ids, "missing-inbound"];
    const result = resourceRelations(catalog, catalog.groups[0]);
    expect(result.complete).toBe(false);
    expect(result.branches[1].id).toBe("missing-inbound");
    expect(result.branches[1].inbound).toBeUndefined();
    catalog.coverage = "partial";
    expect(resourceRelations(catalog, catalog.hosts[0]).complete).toBe(false);
  });
  it("does not call disabled or hidden endpoints healthy or remove their configuration", () => {
    const catalog = consoleResourceCatalogFixture();
    catalog.hosts[0].is_disabled = true;
    catalog.hosts[0].is_hidden = true;
    expect(resourceRelations(catalog, catalog.groups[0]).peers).toEqual(catalog.hosts);
    catalog.hosts[0].group_mode = null;
    expect(resourceRelations(catalog, catalog.groups[0]).complete).toBe(false);
  });
  it("rejects mismatched profiles and keeps missing selections unknown", () => {
    const catalog = consoleResourceCatalogFixture();
    const host = catalog.hosts[0];
    host.profile_id = "missing-profile";
    const result = resourceRelations(catalog, host);
    expect(result.complete).toBe(false);
    expect(result.nodes).toEqual([]);
    expect(result.peers).toEqual([]);
    expect(resourceRelations(catalog, catalog.groups[0]).complete).toBe(false);
    host.profile_id = catalog.profiles[0].id;
    host.node_ids = undefined;
    expect(resourceRelations(catalog, host).nodes).toEqual([]);
    expect(resourceRelations(catalog, host).complete).toBe(false);
    host.group_ids = undefined;
    expect(resourceRelations(catalog, catalog.groups[0]).peers).toEqual([]);
    host.group_ids = ["missing-group"];
    expect(resourceRelations(catalog, host).complete).toBe(false);
  });
});

describe("subscription estimates", () => {
  it("diagnoses a two-inbound group missing HY2 without changing the original allowlist", () => {
    const catalog = consoleResourceCatalogFixture();
    const [group, old] = catalog.groups;
    group.inbound_ids = [...group.inbound_ids, ...old.inbound_ids];
    const host = {
      ...catalog.hosts[0],
      id: "hy2",
      name: "HY2 - Hong Kong",
      group_mode: "ALLOW_ONLY" as const,
      group_ids: [old.id],
      inbound_ids: old.inbound_ids,
    };
    catalog.hosts.push(host);
    const result = resourceRelations(catalog, group);
    expect(result.published).toHaveLength(1);
    expect(result.branches[1].withheld).toEqual([host]);
    expect(publicationChanges(catalog, { ...host, group_ids: [old.id, group.id] })).toMatchObject([
      { before: 1, after: 2 },
      { before: 1, after: 1 },
    ]);
    expect(host.group_ids).toEqual([old.id]);
  });
  it("omits excluded, hidden and disabled hosts and keeps incomplete results unknown", () => {
    const catalog = consoleResourceCatalogFixture();
    const group = catalog.groups[0];
    const host = catalog.hosts[0];
    host.group_ids = [group.id];
    expect(resourceRelations(catalog, group).branches[0].withheld).toEqual([host]);
    host.group_ids = [];
    host.is_hidden = true;
    expect(resourceRelations(catalog, group).published).toEqual([]);
    host.is_hidden = false;
    host.is_disabled = true;
    expect(resourceRelations(catalog, group).published).toEqual([]);
    catalog.coverage = "partial";
    expect(resourceRelations(catalog, group).published).toBeNull();
  });
});

it("applies the same-group rule, de-duplicates by host id and does not mix permissions", () => {
  const catalog = consoleResourceCatalogFixture();
  const [a, b] = catalog.groups;
  const host = catalog.hosts[0];
  host.group_mode = "ALLOW_ONLY";
  host.group_ids = [b.id];
  const ids = [a.id, b.id];
  expect(servicePublication(catalog, ids)?.visible).toEqual([]);
  expect(servicePublication(catalog, ids)?.omitted[0].host.id).toBe(host.id);
  b.inbound_ids = [...a.inbound_ids];
  expect(servicePublication(catalog, ids)).toMatchObject({ visible: [host], omitted: [] });
  host.group_ids.push(a.id);
  expect(servicePublication(catalog, ids)?.visible).toHaveLength(1);
  expect(servicePublication(catalog, [...ids, "missing"])).toBeNull();
});
