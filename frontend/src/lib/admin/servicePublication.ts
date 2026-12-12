import type { components } from "$lib/api/openapi.generated";
import { resourceRelations, servicePublication } from "./resourceRelations";

export type PublicationReport = components["schemas"]["ConsoleServicePublicationOut"];

export function groupComparison(report: PublicationReport) {
  const {
    plan_group_ids: plan,
    configured_group_ids: local,
    observed_group_ids: observed,
  } = report;
  const ids = [...new Set([...(plan ?? []), ...local, ...(observed ?? [])])];
  return ids.map((id) => {
    const saved = local.includes(id);
    const template = plan?.includes(id) ?? null;
    const granted = observed?.includes(id) ?? null;
    return {
      id,
      name: report.catalog.groups.find((group) => group.id === id)?.name,
      template,
      saved,
      granted,
      planMismatch: template !== null && template !== saved,
      scopeMismatch: granted !== null && granted !== saved,
    };
  });
}

function nodeWarning(
  catalog: PublicationReport["catalog"],
  host: PublicationReport["catalog"]["hosts"][number] | undefined
) {
  if (!host?.id) return null;
  const id = host.id;
  const related = resourceRelations(catalog, { ...host, id });
  if (!related.complete) return null;
  if (!related.nodes.length) return "console_rel_no_nodes";
  // Subscription delivery and node health are independent. A missing observation
  // for even one matching node prevents an all-offline conclusion.
  const unavailable = related.nodes.every(
    (node) =>
      node.is_disabled === true ||
      catalog.protocol_options?.some(
        (option) =>
          option.node_id === node.id &&
          option.profile_id === host.profile_id &&
          host.inbound_ids.includes(option.inbound_id) &&
          option.host_ids.includes(id) &&
          option.blockers.includes("protocol_node_offline")
      )
  );
  return unavailable ? "protocol_node_offline" : null;
}

export function comparePublication(report: PublicationReport) {
  const {
    catalog,
    subscription,
    configured_group_ids: configured,
    observed_group_ids: observed,
  } = report;
  const planned = report.plan_group_ids && servicePublication(catalog, report.plan_group_ids);
  const expected = servicePublication(catalog, configured);
  const actual = observed && servicePublication(catalog, observed);
  const delivered =
    subscription.availability === "available" ? new Set(subscription.matched_host_ids) : null;
  const hosts = new Set([
    ...(planned?.visible.map((h) => h.id) ?? []),
    ...(expected?.visible.map((h) => h.id) ?? []),
    ...(actual?.visible.map((h) => h.id) ?? []),
    ...(delivered ?? []),
  ]);
  return [...hosts].map((id) => {
    const host = catalog.hosts.find((h) => h.id === id);
    const template = planned?.visible.some((h) => h.id === id) ?? null;
    const wanted = expected?.visible.some((h) => h.id === id) ?? null;
    const permitted = actual?.visible.some((h) => h.id === id) ?? null;
    const received = delivered?.has(id) ?? null;
    function explanation() {
      if (received && (wanted === false || permitted === false)) return "unexpected";
      if (template && wanted === false) return "template";
      if (wanted && permitted === false) return "grant";
      if (permitted && wanted === false) return "extra_grant";
      if (received) return subscription.renamed_host_ids?.includes(id) ? "renamed" : "returned";
      if (received === null || permitted === null || wanted === null) return "unknown";
      return subscription.unclassified ? "ambiguous" : "absent";
    }
    return {
      id,
      name: host?.name,
      template,
      wanted,
      permitted,
      received,
      reason: explanation(),
      nodeWarning: nodeWarning(catalog, host),
    };
  });
}
