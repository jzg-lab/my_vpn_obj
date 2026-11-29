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
