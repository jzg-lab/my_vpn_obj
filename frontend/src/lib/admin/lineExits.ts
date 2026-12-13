import type { components } from "$lib/api/openapi.generated";
import { catalogResources, type ResourceCatalog } from "./consoleResources";
import { resourceRelations } from "./resourceRelations";

export type LineExits = components["schemas"]["LineExitsOut"];
export type LineNote = components["schemas"]["LineExitNoteOut"];
export type ExitLine = ReturnType<typeof exitLines>[number];

export function exitLines(catalog: ResourceCatalog, info: LineExits | null) {
  const notes = new Map(info?.notes.map((note) => [note.host_id, note]));
  const linked = new Map<string, LineExits["services"]>();
  for (const service of info?.services ?? []) {
    for (const id of service.group_ids) {
      const list = linked.get(id) ?? [];
      list.push(service);
      linked.set(id, list);
    }
  }
  const inventory = new Map(info?.dedicated.map((item) => [item.group_id, item]));
  return catalogResources(catalog, "host").map((host) => {
    const { peers: groups, nodes, complete } = resourceRelations(catalog, host);
    const services = [
      ...new Map(
        groups.flatMap((group) => linked.get(group.id) ?? []).map((s) => [s.service_id, s])
      ).values(),
    ];
    const dedicated = groups.flatMap((group) => {
      const item = inventory.get(group.id);
      return item ? [{ ...item, group: group.name }] : [];
    });
    return {
      host,
      nodes,
      groups,
      complete,
      dedicated,
      services,
      customers: new Set(services.map((s) => s.customer_id)).size,
      note: notes.get(host.id),
    };
  });
}

export function matchesExit(row: ExitLine, query: string) {
  const term = query.trim().toLowerCase();
  return (
    !term ||
    [
      row.host.name,
      row.note?.ip_address,
      ...row.groups.map((g) => g.name),
      ...row.dedicated.map((d) => d.ip_address),
      ...row.services.flatMap((s) => [s.customer_name, s.name]),
    ].some((value) => value?.toLowerCase().includes(term))
  );
}
