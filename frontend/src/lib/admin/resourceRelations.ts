import type { CatalogResource, ResourceCatalog } from "./consoleResources";

export function resourceRelations(catalog: ResourceCatalog, resource: CatalogResource) {
  const identified = (rows: ResourceCatalog["nodes"]): CatalogResource[] =>
    rows.filter((row): row is CatalogResource => typeof row.id === "string" && row.id.length > 0);
  const nodes = identified(catalog.nodes);
  const hosts = identified(catalog.hosts);
  const groups = identified(catalog.groups);
  const branches = [...new Set(resource.inbound_ids)].map((id) => {
    const profile = catalog.profiles.find((item) =>
      item.inbounds.some((inbound) => inbound.id === id)
    );
    const inbound = profile?.inbounds.find((item) => item.id === id);
    const resolved = Boolean(
      profile && (resource.kind !== "host" || resource.profile_id === profile.id)
    );
    const matchingNodes = nodes.filter(
      (node) =>
        resolved &&
        node.inbound_ids.includes(id) &&
        node.profile_id === profile?.id &&
        (resource.kind !== "host" ||
          (resource.node_ids !== undefined &&
            (!resource.node_ids.length || resource.node_ids.includes(node.id))))
    );
    const candidates = hosts.filter(
      (host) => resolved && host.inbound_ids.includes(id) && host.profile_id === profile?.id
    );
    const matchingHosts = candidates.filter(
      (host) =>
        host.group_ids !== undefined &&
        (host.group_mode === "ALLOW_ONLY"
          ? host.group_ids?.includes(resource.id)
          : host.group_mode === "EXCLUDE" && !host.group_ids?.includes(resource.id))
    );
    const matchingGroups = groups.filter(
      (group) =>
        resolved &&
        resource.group_ids !== undefined &&
        group.inbound_ids.includes(id) &&
        (resource.group_mode === "ALLOW_ONLY"
          ? resource.group_ids?.includes(group.id)
          : resource.group_mode === "EXCLUDE" && !resource.group_ids?.includes(group.id))
    );
    return {
      id,
      profile,
      inbound,
      resolved,
      nodes: matchingNodes,
      withheld:
        resource.kind === "group" ? candidates.filter((host) => !matchingHosts.includes(host)) : [],
      peers: resource.kind === "group" ? matchingHosts : matchingGroups,
    };
  });
  const related = (field: "nodes" | "peers") => [
    ...new Map(branches.flatMap((branch) => branch[field]).map((item) => [item.id, item])).values(),
  ];
  const complete =
    catalog.coverage === "complete" &&
    !catalog.blockers.length &&
    ["nodes", "hosts", "groups", "profiles"].every((name) =>
      catalog.sources.some(
        (source) => source.source === name && source.availability === "available"
      )
    ) &&
    branches.every((branch) => branch.resolved) &&
    (resource.kind !== "host" || validHost(resource)) &&
    !hosts.some(
      (host) => host.inbound_ids.some((id) => resource.inbound_ids.includes(id)) && !validHost(host)
    );
  const peers = related("peers");
  const published =
    resource.kind === "group" &&
    complete &&
    peers.every(
      (host) => typeof host.is_hidden === "boolean" && typeof host.is_disabled === "boolean"
    )
      ? peers.filter((host) => !host.is_hidden && !host.is_disabled)
      : null;
  return { branches, nodes: related("nodes"), peers, complete, published };

  function validHost(host: CatalogResource) {
    return (
      (host.group_mode === "ALLOW_ONLY" || host.group_mode === "EXCLUDE") &&
      host.node_ids !== undefined &&
      host.node_ids.every((id) => nodes.some((node) => node.id === id)) &&
      host.group_ids !== undefined &&
      host.group_ids.every((id) => groups.some((group) => group.id === id)) &&
      host.inbound_ids.every((id) =>
        catalog.profiles.some(
          (profile) =>
            profile.id === host.profile_id && profile.inbounds.some((inbound) => inbound.id === id)
        )
      )
    );
  }
}

export function publicationChanges(
  catalog: ResourceCatalog,
  proposed: ResourceCatalog["hosts"][number]
) {
  if (
    proposed.kind !== "host" ||
    !proposed.id ||
    !catalog.hosts.some((host) => host.id === proposed.id)
  )
    return [];
  const next = {
    ...catalog,
    hosts: catalog.hosts.map((host) => (host.id === proposed.id ? proposed : host)),
  };
  return catalog.groups.flatMap((group) => {
    if (
      !group.id ||
      !group.inbound_ids.some(
        (id) =>
          proposed.inbound_ids.includes(id) ||
          catalog.hosts.find((host) => host.id === proposed.id)?.inbound_ids.includes(id)
      )
    )
      return [];
    const target = { ...group, id: group.id };
    const before = resourceRelations(catalog, target).published;
    const after = resourceRelations(next, target).published;
    if (!before || !after || ![...before, ...after].some((host) => host.id === proposed.id))
      return [];
    return [{ id: group.id, name: group.name, before: before.length, after: after.length }];
  });
}

export function servicePublication(catalog: ResourceCatalog, groupIds: string[]) {
  const visible = new Map<string, CatalogResource>();
  const omitted = new Map<string, { host: CatalogResource; reason: string }>();
  const empty = new Set<string>();
  for (const id of new Set(groupIds)) {
    const group = catalog.groups.find((item) => item.id === id);
    if (!group) return null;
    const result = resourceRelations(catalog, { ...group, id });
    if (!result.published) return null;
    for (const host of result.published) visible.set(host.id, host);
    for (const branch of result.branches) {
      if (!branch.peers.length && !branch.withheld.length)
        empty.add(branch.inbound?.tag ?? branch.id);
      for (const host of branch.withheld)
        omitted.set(host.id, {
          host,
          reason: host.group_mode === "ALLOW_ONLY" ? "publish_allow" : "publish_exclude",
        });
      for (const host of branch.peers)
        if (host.is_disabled || host.is_hidden)
          omitted.set(host.id, {
            host,
            reason: host.is_disabled ? "console_rel_disabled" : "console_rel_hidden",
          });
    }
  }
  for (const id of visible.keys()) omitted.delete(id);
  return { visible: [...visible.values()], omitted: [...omitted.values()], empty: [...empty] };
}
