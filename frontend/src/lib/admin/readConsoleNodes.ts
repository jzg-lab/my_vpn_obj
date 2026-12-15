import { builtApiPath, unwrap, type ApiClient, type BuiltApiPath } from "$lib/webapp/publicApi";
import { consoleAccessDenied } from "./consoleServices";
import type { ConsoleNodesPage } from "./consoleNodesTypes";

type ListPath = BuiltApiPath<"/api/admin/console/nodes">;

export async function readConsoleNodes(
  api: ApiClient["api"],
  path: ListPath,
  signal: AbortSignal,
  showInventory?: (page: ConsoleNodesPage) => void
): Promise<ConsoleNodesPage> {
  if (!showInventory || !AbortSignal.any) return unwrap(await api(path, { signal }));
  const pending = new AbortController();
  const active = AbortSignal.any([signal, pending.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Fast responses need one request. Only ask for inventory separately on a slow first load.
  const preview = new Promise<never>((_, reject) => {
    timer = setTimeout(async () => {
      if (active.aborted) return;
      try {
        const page = unwrap(
          await api(builtApiPath<"/api/admin/console/nodes">(`${path}&inventory_only=true`), {
            signal: active,
          })
        );
        if (!active.aborted) showInventory(page);
      } catch (error) {
        if (!active.aborted && consoleAccessDenied(error)) reject(error);
      }
    }, 300);
  });
  try {
    return await Promise.race([api(path, { signal: active }).then(unwrap), preview]);
  } finally {
    clearTimeout(timer);
    pending.abort();
  }
}

export type NodeAlertStatus = "offline" | "unknown";

// A partial group/traffic response may still have a complete node inventory.
export function nodeInventoryTotal(page: ConsoleNodesPage): number | null {
  return page.coverage !== "stale" &&
    page.coverage !== "unavailable" &&
    page.sources.some((s) => s.source === "nodes" && s.availability === "available") &&
    page.total !== null &&
    page.total >= page.nodes.length
    ? page.total
    : null;
}

// Only called for paginated inventories. Avoid loading traffic or locations.
export async function readNodeAlertCount(
  api: ApiClient["api"],
  status: NodeAlertStatus,
  signal: AbortSignal
): Promise<number | null> {
  const page = unwrap(
    await api(
      builtApiPath<"/api/admin/console/nodes">(
        `/admin/console/nodes?inventory_only=true&status=${status}&page_size=1`
      ),
      { signal }
    )
  );
  const total = nodeInventoryTotal(page);
  if (total === null || total === 0) return total;
  return page.nodes.length === 1 && page.nodes[0].status === status ? total : null;
}
