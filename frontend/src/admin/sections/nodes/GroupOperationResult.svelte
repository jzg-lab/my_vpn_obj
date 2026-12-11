<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { AdminButton } from "$components/patterns/admin";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import {
    readResourceOperation,
    resourceOperationsUrl,
    resourceErrorKey,
    type ResourceOperation,
  } from "$lib/admin/resourceOperations";
  let {
    api,
    at,
    operation,
    routePrefix,
  }: {
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    operation: ResourceOperation;
    routePrefix: string;
  } = $props();
  let current = $state(untrack(() => operation));
  let readError = $state(false);
  let checking = $state(false);
  let active = true;
  let unknownReads = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function refresh(force = false) {
    const wasUnknown = current.status === "unknown";
    if (
      !active ||
      checking ||
      (current.status !== "pending" && !wasUnknown) ||
      (wasUnknown && unknownReads >= 3 && !force)
    )
      return;
    if (wasUnknown) unknownReads += 1;
    checking = true;
    try {
      const result = await readResourceOperation(api, current.id);
      if (!active) return;
      current = result;
      readError = false;
    } catch {
      if (!active) return;
      readError = true;
    } finally {
      checking = false;
    }
    if (!active) return;
    if (current.status === "pending") timer = setTimeout(refresh, readError ? 5000 : 2000);
    else if (current.status === "unknown" && unknownReads < 3)
      timer = setTimeout(refresh, readError ? 5000 : 1500);
  }
  onMount(() => {
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  });
  async function refreshManually() {
    if (checking) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    unknownReads = 0;
    readError = false;
    await refresh(true);
  }
  const currentUrl = typeof window === "undefined" ? "https://console.test/" : window.location.href;
  const action = $derived(current.change.operation);
</script>

<div class="group-operation-result" aria-busy={checking}>
  <p role="status">
    {at(
      current.status === "succeeded" || current.status === "pending"
        ? `group_result_${action}_${current.status}`
        : `resource_ops_status_${current.status}`
    )}
  </p>
  {#if readError && (current.status !== "unknown" || unknownReads < 3)}<p role="status">
      {at("group_result_retrying")}
    </p>{/if}
  {#if current.error_code}<p role="alert">{at(resourceErrorKey(current.error_code))}</p>{/if}
  {#if current.status === "unknown" || readError}<AdminButton
      disabled={checking}
      onclick={refreshManually}
      >{at(checking ? "group_result_checking" : "group_result_refresh")}</AdminButton
    >{/if}
  <a href={resourceOperationsUrl(currentUrl, routePrefix, current.id).href}
    >{at("resource_ops_open_record")}</a
  >
</div>

<style>
  .group-operation-result {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
  a {
    color: var(--accent);
  }
</style>
