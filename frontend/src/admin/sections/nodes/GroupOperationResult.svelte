<script lang="ts">
  import { onMount, untrack } from "svelte";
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
  onMount(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (!active || current.status !== "pending") return;
      try {
        const result = await readResourceOperation(api, current.id);
        if (!active) return;
        current = result;
        readError = false;
      } catch {
        if (!active) return;
        readError = true;
      }
      if (current.status === "pending") timer = setTimeout(refresh, readError ? 5000 : 2000);
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  });
  const currentUrl = typeof window === "undefined" ? "https://console.test/" : window.location.href;
  const action = $derived(current.change.operation);
</script>

<p role="status">
  {at(
    current.status === "succeeded" || current.status === "pending"
      ? `group_result_${action}_${current.status}`
      : `resource_ops_status_${current.status}`
  )}
</p>
{#if readError}<p role="status">{at("group_result_retrying")}</p>{/if}
{#if current.error_code}<p role="alert">{at(resourceErrorKey(current.error_code))}</p>{/if}
<a href={resourceOperationsUrl(currentUrl, routePrefix, current.id).href}
  >{at("resource_ops_open_record")}</a
>
