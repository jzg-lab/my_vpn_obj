import { describe, expect, it } from "vitest";
import { consoleResourceCatalogFixture } from "$lib/webapp/mockApi/consoleResourcePreview";
import { comparePublication, groupComparison, type PublicationReport } from "./servicePublication";

function report(): PublicationReport {
  const catalog = consoleResourceCatalogFixture();
  const ids = [catalog.groups[0].id];
  const now = catalog.observed_at;
  return {
    catalog,
    service_id: "service",
    service_revision: 2,
    plan_id: "plan",
    plan_name: "Monthly",
    plan_revision: 2,
    purchase_revision: 1,
    status: "active",
    resource_type: "shared",
    plan_group_ids: ids,
    configured_group_ids: ids,
    observed_group_ids: ids,
    identity: "confirmed",
    remote_status: "ACTIVE",
    terms_match: true,
    sync_pending: false,
    sync_error: null,
    sync_confirmed_at: now,
    last_usage_sync_at: now,
    used_bytes: 6,
    quota_bytes: 10,
    expires_at: now,
    observed_at: now,
    subscription: {
      availability: "available",
      total: 1,
      observed_at: now,
      matched_host_ids: [catalog.hosts[0].id],
      renamed_host_ids: [],
      unclassified: 0,
      duplicates: 0,
    },
    data_plane_verified: false,
  };
}

describe("per-service publication observations", () => {
  it("separates template drift, missing grants and unexpected grants", () => {
    const data = report();
    data.subscription = { ...data.subscription, total: 0, matched_host_ids: [] };
    data.configured_group_ids = [];
    data.observed_group_ids = [];
    expect(groupComparison(data)[0]).toMatchObject({ planMismatch: true, scopeMismatch: false });
    expect(comparePublication(data)[0].reason).toBe("template");
    data.configured_group_ids = data.plan_group_ids!;
    expect(comparePublication(data)[0].reason).toBe("grant");
    data.observed_group_ids = data.plan_group_ids;
    data.plan_group_ids = null;
    data.configured_group_ids = [];
    expect(comparePublication(data)[0].reason).toBe("extra_grant");
    data.subscription.matched_host_ids = [data.catalog.hosts[0].id!];
    expect(comparePublication(data)[0].reason).toBe("unexpected");
  });
  it("never reports absence without complete, unambiguous evidence", () => {
    const data = report();
    expect(comparePublication(data)[0].reason).toBe("returned");
    data.subscription.renamed_host_ids = [data.catalog.hosts[0].id!];
    expect(comparePublication(data)[0].reason).toBe("renamed");
    data.subscription.matched_host_ids = [];
    data.subscription.unclassified = 1;
    expect(comparePublication(data)[0].reason).toBe("ambiguous");
    data.subscription.unclassified = 0;
    expect(comparePublication(data)[0].reason).toBe("absent");
    data.subscription.availability = "denied";
    expect(comparePublication(data)[0].reason).toBe("unknown");
    data.observed_group_ids = null;
    expect(groupComparison(data)[0]).toMatchObject({ granted: null, scopeMismatch: false });
    data.catalog.coverage = "partial";
    expect(comparePublication(data)).toEqual([]);
  });
  it("keeps subscription evidence when a matching node is offline, absent or unknown", () => {
    const data = report();
    const { catalog } = data;
    const node = catalog.nodes[0];
    const option = catalog.protocol_options![0];
    expect(comparePublication(data)[0].nodeWarning).toBeNull();
    option.blockers = ["protocol_node_offline"];
    expect(comparePublication(data)[0]).toMatchObject({
      reason: "returned",
      nodeWarning: "protocol_node_offline",
    });
    catalog.nodes.push({ ...node, id: "unobserved" });
    catalog.hosts[0].node_ids = [];
    expect(comparePublication(data)[0].nodeWarning).toBeNull();
    catalog.nodes.pop();
    node.inbound_ids = [];
    expect(comparePublication(data)[0].nodeWarning).toBe("console_rel_no_nodes");
    catalog.coverage = "partial";
    expect(comparePublication(data)[0].nodeWarning).toBeNull();
  });
  it("never applies shared template comparison to dedicated exits", () => {
    const data = report();
    data.resource_type = "dedicated";
    data.plan_group_ids = null;
    expect(groupComparison(data)[0]).toMatchObject({
      template: null,
      planMismatch: false,
      saved: true,
      granted: true,
    });
  });
});
