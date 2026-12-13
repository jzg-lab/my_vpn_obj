import { catalogResources, type ResourceCatalog } from "./consoleResources";
import { serviceDate } from "$lib/webapp/independentServices";
import { adminNodeName } from "./nodeLabels";
import { exitLines, type LineExits } from "./lineExits";

export type LinkKind = "customer" | "service" | "plan" | "node" | "group" | "host";
export type LinkTarget = { kind: LinkKind; id: string };
export type LinkItem = LinkTarget & { name: string; detail?: string; expires?: string };
export const keyFor = (item: LinkTarget) => item.kind + ":" + item.id;

export function relationships(catalog: ResourceCatalog, info: LineExits) {
  const groups = catalogResources(catalog, "group");
  const nodes = catalog.nodes.filter((n): n is typeof n & { id: string } => !!n.id);
  const serviceItems: LinkItem[] = info.services.map((s) => ({
    kind: "service",
    id: s.service_id,
    name: s.name,
    detail: s.customer_name,
    expires: serviceDate(s.expires_at),
  }));
  const customers = [
    ...new Map(
      info.services.map((s) => [
        s.customer_id,
        { kind: "customer" as const, id: String(s.customer_id), name: s.customer_name },
      ])
    ).values(),
  ];
  const plans: LinkItem[] = info.plans.map((p) => ({ kind: "plan", id: p.id, name: p.name }));
  const allGroups: LinkItem[] = groups.map((g) => ({ kind: "group", id: g.id, name: g.name }));
  const allNodes: LinkItem[] = nodes.map((n) => ({
    kind: "node",
    id: n.id,
    name: adminNodeName(catalog.node_labels?.[n.id] ?? n),
  }));
  const lines = exitLines(catalog, info).map((line) => {
    return {
      ...line,
      nodes: allNodes.filter((n) => line.nodes.some((node) => node.id === n.id)),
      item: {
        kind: "host" as const,
        id: line.host.id,
        name: line.host.name,
        detail: [line.note?.ip_address, ...line.dedicated.map((d) => d.ip_address)]
          .filter(Boolean)
          .join(", "),
      },
    };
  });
  const items: LinkItem[] = [
    ...customers,
    ...plans,
    ...allGroups,
    ...allNodes,
    ...lines.map((l) => l.item),
    ...serviceItems,
  ];
  // A user can have multiple subscriptions with the same name and expiry.
  const duplicates = new Map<string, number>();
  for (const item of items) {
    const key = JSON.stringify([item.kind, item.name, item.detail, item.expires]);
    const count = (duplicates.get(key) ?? 0) + 1;
    duplicates.set(key, count);
    if (count > 1) item.name += " · " + count;
  }
  function scope(target: LinkTarget) {
    const { id, kind } = target;
    const item = items.find((it) => keyFor(it) === keyFor(target));
    const plan = kind === "plan" ? info.plans.find((p) => p.id === id) : undefined;
    const selected =
      kind === "service" ? info.services.find((s) => s.service_id === id) : undefined;
    const network = kind === "node" || kind === "group" || kind === "host";
    let routes = lines.filter((r) =>
      kind === "host"
        ? r.host.id === id
        : kind === "node"
          ? r.nodes.some((n) => n.id === id)
          : kind === "group" && r.groups.some((g) => g.id === id)
    );
    const ids = new Set(kind === "group" ? [id] : routes.flatMap((r) => r.groups.map((g) => g.id)));
    const services = info.services.filter((s) =>
      kind === "plan"
        ? s.plan_id === id
        : kind === "customer"
          ? String(s.customer_id) === id
          : kind === "service"
            ? s.service_id === id
            : s.group_ids.some((g) => ids.has(g))
    );
    const serviceIds = new Set(services.map((s) => s.service_id));
    const planIds = new Set(services.map((s) => s.plan_id));
    if (!network) {
      const configured = plan ? plan.group_ids : services.flatMap((s) => s.group_ids);
      for (const g of configured) ids.add(g);
      routes = lines.filter((r) => r.groups.some((g) => ids.has(g.id)));
    }
    const relatedPlans = plans.filter((p, i) =>
      network
        ? info.plans[i].group_ids.some((g) => ids.has(g)) ||
          (info.plans[i].dedicated && planIds.has(p.id))
        : planIds.has(p.id)
    );
    const template = selected && info.plans.find((p) => p.id === selected.plan_id && !p.dedicated);
    const extra = template
      ? allGroups.filter((g) => ids.has(g.id) && !template.group_ids.includes(g.id))
      : [];
    const omitted = template
      ? allGroups.filter((g) => !ids.has(g.id) && template.group_ids.includes(g.id))
      : [];
    const customer = selected
      ? customers.find((c) => c.id === String(selected.customer_id))
      : undefined;
    return {
      item,
      plan,
      extra,
      omitted,
      customer,
      routes: routes.map((route) => ({
        ...route,
        via: allGroups.filter(
          (g) => ids.has(g.id) && route.groups.some((group) => group.id === g.id)
        ),
        dedicated: route.dedicated.filter(
          (d) =>
            ids.has(d.group_id) &&
            (network || (!!d.service_id && serviceIds.has(d.service_id) && !plan))
        ),
      })),
      groups: allGroups.filter((g) => ids.has(g.id)),
      missingGroups: [...ids, ...(template?.group_ids ?? [])].some(
        (g) => !groups.some((group) => group.id === g)
      ),
      plans: relatedPlans,
      services: serviceItems.filter((s) => serviceIds.has(s.id)),
      customers: new Set(services.map((s) => s.customer_id)).size,
      network,
    };
  }
  return {
    scope,
    items,
    partial:
      catalog.coverage !== "complete" ||
      !!catalog.blockers.length ||
      lines.some((r) => !r.complete),
  };
}
