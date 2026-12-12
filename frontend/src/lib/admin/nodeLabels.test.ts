import { describe, expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "../webapp/mockApi/consoleResourcePreview";
import { consoleNodeFixture } from "./consoleNodesFixtures";
import { adminNodeName, groupEntryLabels, inboundProtocol } from "./nodeLabels";

describe("administrator server labels", () => {
  it("keeps the region, provider and private note in order and skips missing fields", () => {
    expect(
      adminNodeName({
        name: "raw",
        country_code: "JP",
        region: "Tokyo",
        provider: "Vendor",
        display_name: "Relay",
      })
    ).toBe("🇯🇵 Tokyo · Vendor · Relay");
    expect(adminNodeName({ name: "raw", country_code: "XX", provider: " " })).toBe("raw");
  });

  it("uses configuration before conventional tags and preserves unknown tags", () => {
    expect(inboundProtocol({ protocol: "vless", tag: "HY2_93" })).toBe("VLESS");
    expect(inboundProtocol({ protocol: "hysteria", tag: "HY2_US" })).toBe("HY2");
    expect(inboundProtocol({ protocol: null, tag: "VLESS_REALITY_103" })).toBe("VLESS");
    expect(inboundProtocol({ protocol: null, tag: "private-entry" })).toBe("private-entry");
  });

  it("keeps one option per inbound and lists each server sharing it by UUID", () => {
    const catalog = consoleResourceCatalogFixture();
    const original = catalog.nodes[0];
    const other = { ...original, id: "another-node" };
    catalog.nodes.push(other);
    catalog.node_labels = {
      [original.id]: { ...consoleNodeFixture, display_name: "Relay A" },
      [other.id]: {
        ...consoleNodeFixture,
        id: other.id,
        display_name: "Relay B",
        address: "192.0.2.2",
      },
    };
    const [first, second] = groupEntryLabels(catalog, "Unassigned");
    expect(first.lines.map((line) => line.address)).toEqual(["192.0.2.1", "192.0.2.2"]);
    expect(first.names).toContain("Relay A · VLESS");
    expect(first.names).toContain("Relay B · VLESS");
    expect(second.names).toBe("Unassigned · VLESS");
    expect(second.showDetail).toBe(true);
    expect(catalog.hosts[0].name).not.toContain("Relay");
  });

  it("keeps indistinguishable server entries selectable by their own IDs", () => {
    const catalog = consoleResourceCatalogFixture();
    const [one, two] = catalog.profiles[0].inbounds;
    two.tag = one.tag;
    catalog.nodes[0].inbound_ids = [one.id, two.id];
    const [a, b] = groupEntryLabels(catalog, "Unassigned");
    expect(a.showDetail && b.showDetail).toBe(true);
    expect(a.detail).toContain(one.id);
    expect(b.detail).toContain(two.id);
  });
});
