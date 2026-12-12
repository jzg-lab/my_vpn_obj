import { writable } from "svelte/store";
import type { components } from "$lib/api/openapi.generated";
import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
import { createResourcePreview, type ResourcePreview } from "./resourcePreview";
import { validResourceChange } from "$lib/admin/resourceIntent";

export type ResourceCatalog = components["schemas"]["ConsoleResourceCatalogOut"];
export type DraftTarget = { kind: "group" | "host"; id: string; remove?: boolean };
type HostPatch = components["schemas"]["ResourceHostPatch"];
type SafeHostPatch = {
  [
    K in
      | "name"
      | "profile_id"
      | "inbound_id"
      | "node_ids"
      | "is_disabled"
      | "is_hidden"
      | "group_mode"
      | "group_ids"
  ]: NonNullable<HostPatch[K]>;
};
// The wire patch omits endpoint fields; explicit null is rejected by the backend.
export type DraftChange =
  | components["schemas"]["ResourceGroupDelete"]
  | components["schemas"]["ResourceHostDelete"]
  | components["schemas"]["ResourceGroupChange"]
  | {
      operation: "host_update";
      target_id: string;
      patch: SafeHostPatch & Partial<Pick<HostPatch, "address" | "port">>;
    };
type State = {
  catalog: ResourceCatalog | null;
  change: DraftChange | null;
  preview: ResourcePreview | null;
  busy: "catalog" | "preview" | "revalidate" | null;
  failed: boolean;
  confirmed: boolean;
  validation: "unchanged" | "changed" | "incomplete" | "failed" | null;
};

export function catalogAvailable(catalog: ResourceCatalog | null): catalog is ResourceCatalog {
  return Boolean(
    catalog?.draft_available &&
    catalog.coverage === "complete" &&
    !catalog.blockers.length &&
    ["metadata", "nodes", "hosts", "groups", "profiles"].every((name) =>
      catalog.sources.some((source) => source.source === name)
    ) &&
    catalog.sources.every((source) => source.availability === "available")
  );
}

export function initialDraft(catalog: ResourceCatalog, target: DraftTarget): DraftChange | null {
  if (!catalogAvailable(catalog)) return null;
  if (target.remove) {
    const rows = target.kind === "group" ? catalog.groups : catalog.hosts;
    return rows.some((row) => row.id === target.id)
      ? {
          operation: target.kind === "group" ? "group_delete" : "host_delete",
          target_id: target.id,
        }
      : null;
  }
  if (target.kind === "group") {
    const group = catalog.groups.find((item) => item.id === target.id);
    return group?.id
      ? {
          operation: "group_inbounds",
          target_id: group.id,
          inbound_ids: [...group.inbound_ids],
          name: group.name === "Default-Squad" ? null : group.name,
        }
      : null;
  }
  const host = catalog.hosts.find((item) => item.id === target.id);
  if (
    !host?.id ||
    !host.profile_id ||
    !Array.isArray(host.node_ids) ||
    !Array.isArray(host.group_ids) ||
    host.inbound_ids.length !== 1 ||
    host.group_mode === null ||
    host.is_disabled === null ||
    host.is_hidden === null
  )
    return null;
  return {
    operation: "host_update",
    target_id: host.id,
    patch: {
      name: host.name,
      profile_id: host.profile_id,
      inbound_id: host.inbound_ids[0],
      node_ids: [...host.node_ids],
      group_mode: host.group_mode,
      group_ids: [...host.group_ids],
      is_disabled: host.is_disabled,
      is_hidden: host.is_hidden,
    },
  };
}

export function validDraft(catalog: ResourceCatalog | null, change: DraftChange | null): boolean {
  if (!catalogAvailable(catalog) || !change || !validResourceChange({ ...change })) return false;
  const known = (ids: string[], options: { id: string | null }[]) =>
    new Set(ids).size === ids.length && ids.every((id) => options.some((item) => item.id === id));
  if (change.operation === "group_inbounds")
    return (
      catalog.groups.some((item) => item.id === change.target_id) &&
      known(
        change.inbound_ids,
        catalog.profiles.flatMap((profile) => profile.inbounds)
      )
    );
  if (change.operation === "group_delete")
    return catalog.groups.some((row) => row.id === change.target_id);
  if (change.operation === "host_delete")
    return catalog.hosts.some((row) => row.id === change.target_id);
  const patch = change.patch;
  return (
    catalog.hosts.some((item) => item.id === change.target_id) &&
    Boolean(
      catalog.profiles
        .find((item) => item.id === patch.profile_id)
        ?.inbounds.some(
          (item) => item.id === patch.inbound_id && item.profile_id === patch.profile_id
        )
    ) &&
    known(patch.node_ids, catalog.nodes) &&
    known(patch.group_ids, catalog.groups)
  );
}

export function createResourceDraftPreview(
  api: ApiClient["api"],
  target: DraftTarget,
  initialCatalog?: ResourceCatalog
) {
  const review = createResourcePreview(api);
  let controller: AbortController | null = null;
  let destroyed = false;
  let catalog = initialCatalog ?? null;
  let change: DraftChange | null = null;
  const store = writable<State>();
  const unsubscribe = review.subscribe((value) => {
    store.set({ ...value, catalog, change });
  });

  function setChange(next: DraftChange | null) {
    if (destroyed || controller) return;
    change = next;
    const valid =
      next &&
      next.target_id === target.id &&
      next.operation.startsWith(target.kind + "_") &&
      next.operation.endsWith("_delete") === Boolean(target.remove) &&
      validDraft(catalog, next);
    review.setChange(valid ? next : null);
    store.update((value) => ({ ...value, catalog, change }));
  }
  if (catalog) setChange(initialDraft(catalog, target));

  async function loadCatalog() {
    if (destroyed) return;
    controller?.abort();
    const request = new AbortController();
    controller = request;
    catalog = null;
    change = null;
    review.setChange(null);
    store.update((value) => ({ ...value, catalog, change, busy: "catalog", failed: false }));
    try {
      const result = unwrap(
        await api("/admin/console/resources/catalog", { signal: request.signal })
      );
      if (request.signal.aborted) return;
      controller = null;
      catalog = result;
      setChange(initialDraft(result, target));
      store.update((value) => ({ ...value, busy: null }));
    } catch {
      if (!request.signal.aborted) {
        controller = null;
        store.update((value) => ({ ...value, busy: null, failed: true }));
      }
    }
  }
  return {
    ...review,
    subscribe: store.subscribe,
    loadCatalog,
    setChange,
    destroy() {
      destroyed = true;
      controller?.abort();
      unsubscribe();
      review.destroy();
    },
  };
}
