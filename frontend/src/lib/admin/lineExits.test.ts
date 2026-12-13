import { expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "$lib/webapp/mockApi/consoleResourcePreview";
import { relationships } from "./relationships";
import { exitLines, matchesExit, type LineExits } from "./lineExits";

it("shows a home line without inventory, and never infers an IP from the entry address", () => {
  const catalog = consoleResourceCatalogFixture();
  catalog.groups[0].name = "Home Broadband";
  const [row] = exitLines(catalog, { plans: [], notes: [], dedicated: [], services: [] });
  expect(matchesExit(row, "home")).toBe(true);
  expect(matchesExit(row, "hk.example.test")).toBe(false);
  expect(row.note).toBeUndefined();
  expect(row.dedicated).toEqual([]);
});
it("deduplicates customers and services across groups and respects exclusions", () => {
  const catalog = consoleResourceCatalogFixture();
  const [first, second] = catalog.groups;
  second.inbound_ids = first.inbound_ids;
  const service = {
    customer_id: 2,
    customer_name: "Customer",
    expires_at: "2027-03-13T15:59:00Z",
    service_id: "a",
    plan_id: "t",
    name: "Monthly",
    group_ids: [first.id, second.id],
  };
  const info: LineExits = {
    plans: [],
    notes: [],
    dedicated: [
      { service_id: null, group_id: second.id, verified: false, ip_address: "192.0.2.1" },
    ],
    services: [service, { ...service, service_id: "b", group_ids: [second.id] }],
  };
  const [row] = exitLines(catalog, info);
  expect(row.services).toHaveLength(2);
  expect(row.customers).toBe(1);
  expect(row.dedicated[0].verified).toBe(false);
  catalog.hosts[0].group_ids = [second.id];
  const [filtered] = exitLines(catalog, info);
  expect(filtered.dedicated).toHaveLength(0);
  expect(filtered.services).toEqual([service]);
});

it("distinguishes the current template from an individual service and its dedicated neighbors", () => {
  const catalog = consoleResourceCatalogFixture();
  const [broadband, regular] = catalog.groups;
  const service = {
    customer_id: 2,
    customer_name: "An",
    service_id: "a",
    plan_id: "t",
    expires_at: "2027-03-13T15:59:00Z",
    name: "Regular",
    group_ids: [regular.id, broadband.id],
  };
  const info: LineExits = {
    notes: [],
    plans: [
      {
        id: "t",
        name: "Regular",
        group_ids: [regular.id],
        enabled: true,
        archived: false,
        dedicated: false,
      },
    ],
    dedicated: [
      { service_id: "b", group_id: broadband.id, verified: true, ip_address: "192.0.2.1" },
    ],
    services: [
      service,
      { ...service, service_id: "b", plan_id: "private", group_ids: [broadband.id] },
    ],
  };
  const { scope } = relationships(catalog, info);
  const template = scope({ kind: "plan", id: "t" });
  expect(template.services.map((s) => s.id)).toEqual(["a"]);
  expect(template.routes).toHaveLength(0);
  const selected = scope({ kind: "service", id: "a" });
  expect(selected.extra.map((g) => g.id)).toEqual([broadband.id]);
  expect(selected.omitted).toEqual([]);
  expect(selected.routes[0].via.map((g) => g.id)).toEqual([broadband.id]);
  expect(selected.routes[0].dedicated).toHaveLength(0);
  expect(scope({ kind: "service", id: "b" }).routes[0].dedicated).toHaveLength(1);
  const node = scope({ kind: "node", id: catalog.nodes[0].id });
  expect(node.customers).toBe(1);
  expect(node.services).toHaveLength(2);
  expect(node.plans).toHaveLength(0);
  catalog.hosts[0].group_ids = [broadband.id];
  expect(
    relationships(catalog, info).scope({ kind: "node", id: catalog.nodes[0].id }).services
  ).toHaveLength(0);
});
