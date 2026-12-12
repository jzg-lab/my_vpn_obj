import { describe, expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "$lib/webapp/mockApi/consoleResourcePreview";
import { resourceOperationFixture } from "$lib/webapp/mockApi/consoleResourceOperations";
import { protocolDraft, type ProtocolInput, type ProtocolOption } from "./protocolPublication";
import { resourceRecovery } from "./resourceOperations";
import { validResourceChange } from "./resourceIntent";

function example() {
  const catalog = consoleResourceCatalogFixture();
  const option = catalog.protocol_options![0];
  const input: ProtocolInput = {
    groupId: catalog.groups[0].id,
    hostId: catalog.hosts[0].id,
    region: "Hong Kong",
    address: "hk.example.test",
    port: "443",
    expires: "2032-06-01T12:00:00Z",
    confirmed: true,
  };
  const draft = (attributes: Partial<ProtocolInput> = {}, changes: Partial<ProtocolOption> = {}) =>
    protocolDraft(
      catalog,
      { ...option, ...changes },
      { ...input, ...attributes },
      Date.parse("2031-01-01T00:00Z")
    );
  return { catalog, option, input, draft };
}
describe("publication from active inbounds", () => {
  it("limits a new VLESS line to one group and node and keeps manual checks separate", () => {
    const { input, option, draft } = example();
    const change = draft({}, { host_ids: [] }).change;
    expect(change).toMatchObject({
      operation: "host_create",
      name: "VLESS - Hong Kong",
      group_mode: "ALLOW_ONLY",
      group_ids: [input.groupId],
      node_ids: [option.node_id],
      publication: { certificate_expires_at: null, transport: "tcp" },
    });
    expect(validResourceChange(change)).toBe(true);
    if (change?.operation !== "host_create") throw new Error("Missing preview");
    expect(
      validResourceChange({
        ...change,
        publication: { ...change.publication, privateKey: "forbidden" },
      })
    ).toBe(false);
    expect(draft({ region: "香港" }, { host_ids: [] }).change).toBeNull();
    expect(draft({ port: "0" }, { host_ids: [] }).issues).toContain("protocol_port");
    expect(draft({ address: "https://invalid/" }, { host_ids: [] }).issues).toContain(
      "protocol_address"
    );
    expect(draft({ confirmed: false }, { host_ids: [] }).change).toBeNull();
  });
  it("requires future TLS expiry, blocks stale or offline sources and duplicate names", () => {
    const { catalog, draft } = example();
    const hy: Partial<ProtocolOption> = {
      host_ids: [],
      protocol: "hy2",
      transport: "udp",
      security: "tls",
    };
    expect(draft({}, hy).change).toMatchObject({
      name: "HY2 - Hong Kong",
      publication: { transport: "udp", certificate_expires_at: "2032-06-01T12:00:00Z" },
    });
    for (const expires of ["", "invalid", "2031-01-01T00:00Z", "2030-01-01T00:00Z"]) {
      expect(draft({ expires }, hy).issues).toContain("protocol_certificate");
    }
    expect(draft({}, { ...hy, blockers: ["protocol_node_offline"] }).change).toBeNull();
    expect(draft({ groupId: "unknown" }, hy).change).toBeNull();
    catalog.hosts[0].name = "hy2 - Hong Kong";
    expect(draft({}, hy).issues).toContain("protocol_duplicate");
  });
  it("only adds the missing group for allow lists and removes the one exclusion for deny lists", () => {
    const { draft, catalog, input } = example();
    const old = catalog.groups[1].id;
    const host = catalog.hosts[0];
    expect(draft().issues).toContain("protocol_already");
    host.group_mode = "ALLOW_ONLY";
    host.group_ids = [old];
    expect(draft().change).toMatchObject({
      operation: "host_update",
      patch: { group_mode: "ALLOW_ONLY", group_ids: [input.groupId, old].sort() },
    });
    expect(host.group_ids).toEqual([old]);
    host.group_mode = "EXCLUDE";
    host.group_ids = [input.groupId, old];
    expect(draft().change).toMatchObject({ patch: { group_mode: "EXCLUDE", group_ids: [old] } });
    host.is_hidden = true;
    expect(draft().issues).toContain("protocol_hidden");
    host.is_hidden = false;
    host.node_ids = [];
    expect(draft().issues).toContain("protocol_shared_host");
  });
  it("offers only a disable preview after verified creation and never assumes a missing reply succeeded", () => {
    const { draft, input } = example();
    const change = draft({}, { host_ids: [] }).change;
    if (change?.operation !== "host_create") throw new Error("Missing preview");
    const operation = resourceOperationFixture(change);
    expect(resourceRecovery(operation)).toBeNull();
    operation.status = "succeeded";
    operation.gate_active = false;
    operation.target_id = input.hostId;
    operation.observation = {
      observed_at: operation.created_at,
      values: { ...operation.preview.proposed!, id: input.hostId },
      configuration: "matched",
      correlation: "response_uuid",
      runtime: "unverified",
      restart: "not_requested",
    };
    expect(resourceRecovery(operation)).toBeNull();
    operation.observation.publication_digest = "a".repeat(64);
    expect(resourceRecovery(operation)).toEqual({
      operation: "host_update",
      target_id: input.hostId,
      patch: { is_disabled: true },
    });
    operation.status = "unknown";
    expect(resourceRecovery(operation)).toBeNull();
  });
});
