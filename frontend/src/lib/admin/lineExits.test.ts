import { expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "$lib/webapp/mockApi/consoleResourcePreview";
import { exitLines, matchesExit, type LineExits } from "./lineExits";

it("shows a home line without inventory, and never infers an IP from the entry address", () => {
  const catalog = consoleResourceCatalogFixture();
  catalog.groups[0].name = "Home Broadband";
  const [row] = exitLines(catalog, { notes: [], dedicated: [], services: [] });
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
    service_id: "a",
    name: "Monthly",
    group_ids: [first.id, second.id],
  };
  const info: LineExits = {
    notes: [],
    dedicated: [{ group_id: second.id, verified: false, ip_address: "192.0.2.1" }],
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
