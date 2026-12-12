<script lang="ts">
  import { onDestroy } from "svelte";
  import { AdminButton, AdminBadge } from "$components/patterns/admin";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { resourcesRouteUrl, type ResourceCatalog } from "$lib/admin/consoleResources";
  import type {
    ConsoleServiceResources,
    ConsoleNodesTranslate,
  } from "$lib/admin/consoleNodesTypes";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { servicePublication } from "$lib/admin/resourceRelations";
  let {
    resources,
    api,
    at,
    routePrefix,
  }: {
    resources: ConsoleServiceResources;
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    routePrefix: string;
  } = $props();
  let catalog = $state<ResourceCatalog>();
  let loading = $state(false);
  let failed = $state(false);
  const controller = new AbortController();
  onDestroy(() => controller.abort());
  const result = $derived(catalog && servicePublication(catalog, resources.configured_group_ids));
  async function load() {
    if (loading) return;
    loading = true;
    failed = false;
    catalog = undefined;
    try {
      catalog = unwrap(
        await api("/admin/console/resources/catalog", { signal: controller.signal })
      );
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }
  function link(id: string) {
    return resourcesRouteUrl(
      window.location.href,
      { kind: "host", resourceId: id, query: "" },
      routePrefix
    ).href;
  }
</script>

<details
  class="publication"
  ontoggle={(event) => {
    if (event.currentTarget.open && !catalog) void load();
  }}
>
  <summary>{at("publish_service")}</summary>
  <p>{at("publish_configured")}</p>
  {#if !resources.currently_eligible}<p>
      {at(
        resources.status === "pending"
          ? "console_nodes_pending_configuration"
          : "console_nodes_ineligible"
      )}
    </p>{/if}
  {#if loading}<p role="status">{at("loading")}</p>
  {:else if failed}<p role="alert">{at("console_catalog_load_failed")}</p>
  {:else if result && catalog}
    <p>{at("console_resource_observed_at")} · {serviceDate(catalog.observed_at)}</p>
    <strong>{at("publish_visible", { count: result.visible.length })}</strong>
    {#each result.visible as host (host.id)}<p>
        <a href={link(host.id)} onclick={navigateConsoleLink}>{host.name} · …{host.id.slice(-8)}</a>
      </p>{/each}
    {#each result.omitted as item (item.host.id)}
      <p>
        <a href={link(item.host.id)} onclick={navigateConsoleLink}
          >{item.host.name} · …{item.host.id.slice(-8)}</a
        >
        <AdminBadge wrap variant="warning">{at(item.reason)}</AdminBadge>
      </p>
    {/each}
    {#each result.empty as tag}<p>{tag} · {at("publish_absent")}</p>{/each}
  {:else if catalog}<p role="status">{at("console_rel_partial")}</p>{/if}
  <AdminButton disabled={loading} onclick={load}>{at("refresh")}</AdminButton>
</details>

<style>
  .publication {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
    padding-block: 8px;
    font-weight: 600;
  }
  a {
    color: var(--accent);
  }
</style>
