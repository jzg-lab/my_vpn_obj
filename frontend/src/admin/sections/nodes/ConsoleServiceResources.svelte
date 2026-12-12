<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { AdminButton } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type {
    ConsoleServiceResources,
    ConsoleNodesTranslate,
  } from "$lib/admin/consoleNodesTypes";
  import ServicePublication from "./ServicePublication.svelte";
  import ConsoleServiceResourcesView from "./ConsoleServiceResourcesView.svelte";
  import type { UserService } from "$lib/admin/servicePlans";
  let {
    api,
    at,
    serviceId,
    routePrefix = "",
    service,
    reportService,
    onOpenService,
  }: {
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    serviceId: string;
    routePrefix?: string;
    service?: UserService;
    reportService?: UserService;
    onOpenService?: (serviceId: string) => void;
  } = $props();
  let resources = $state<ConsoleServiceResources | null>(null);
  let loading = $state(true);
  let failed = $state(false);
  let request = 0;
  let controller: AbortController | null = null;
  const currentServiceId = $derived(serviceId);
  let scope = "";
  async function load(id: string) {
    const token = ++request;
    controller?.abort();
    controller = new AbortController();
    if (scope !== id) {
      scope = id;
      resources = null;
    }
    loading = true;
    failed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/console/services/{service_id}/resources">(
            `/admin/console/services/${encodeURIComponent(id)}/resources`
          ),
          { signal: controller.signal }
        )
      );
      if (token === request) resources = result;
    } catch {
      if (token === request) failed = true;
    } finally {
      if (token === request) loading = false;
    }
  }
  $effect(() => {
    const id = currentServiceId;
    untrack(() => void load(id));
  });
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<section aria-label={at("console_nodes_resources")} aria-busy={loading}>
  {#if loading}<p role="status">{at("loading")}</p>
  {/if}
  {#if failed}<p role="alert">{at("console_nodes_resources_failed")}</p>
    <AdminButton onclick={() => load(serviceId)}>{at("refresh")}</AdminButton>
  {:else if resources}<ConsoleServiceResourcesView
      {resources}
      {at}
      {routePrefix}
      {service}
      {onOpenService}
      currentUrl={typeof window === "undefined"
        ? "http://localhost/admin/services"
        : window.location.href}
    />
    {#if !loading && resources.service_id === serviceId}
      {#key resources}<ServicePublication
          service={reportService ?? service}
          {resources}
          {api}
          {at}
          {routePrefix}
        />{/key}
    {/if}
  {/if}
</section>
