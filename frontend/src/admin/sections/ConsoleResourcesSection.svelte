<script lang="ts">
  import { readGroupPlans, type GroupPlans } from "$lib/admin/groupPlans";
  import { onMount, onDestroy, tick } from "svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import Input from "$components/ui/input.svelte";
  import {
    AdminButton,
    AdminEmptyState,
    AdminField,
    AdminListToolbar,
    AdminSelect,
  } from "$components/patterns/admin";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import {
    catalogResources,
    filterCatalogResources,
    readResourcesRoute,
    resourcesRouteUrl,
    type ResourceCatalog,
    type ResourcesRoute,
  } from "$lib/admin/consoleResources";
  import ConsoleResourceTopology from "./nodes/ConsoleResourceTopology.svelte";
  import { TriangleAlert, Search, RefreshCw } from "$components/ui/icons.js";
  import ResourcePermissions from "./nodes/ResourcePermissions.svelte";
  import ConsoleResourceCatalogStatus from "./nodes/ConsoleResourceCatalogStatus.svelte";
  import ConsoleResourceCatalogTable from "./nodes/ConsoleResourceCatalogTable.svelte";
  import ConsoleResourceCards from "./nodes/ConsoleResourceCards.svelte";
  import ConsoleResourceDraftPreview from "./nodes/ConsoleResourceDraftPreview.svelte";
  import ConsoleResourceDetail from "./nodes/ConsoleResourceDetail.svelte";
  import ResourceCreateDialog from "./nodes/ResourceCreateDialog.svelte";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { resourceOperationsUrl } from "$lib/admin/resourceOperations";
  let {
    api,
    at,
    routePrefix = "",
    onOpenUserCard,
  }: {
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    routePrefix?: string;
    onOpenUserCard: (id: unknown) => void;
  } = $props();
  const initialRoute = readResourcesRoute(
    typeof window === "undefined" ? "" : window.location.search
  );
  let route = $state(initialRoute);
  let query = $state(initialRoute.query);
  let currentUrl = $state(
    typeof window === "undefined" ? "http://localhost/admin/node-resources" : window.location.href
  );
  const cache = typeof window === "undefined" ? null : useQueryClient();
  const catalogKey = ["console-resource-catalog"] as const;
  const previous = cache?.getQueryState<ResourceCatalog>(catalogKey);
  let catalog = $state<ResourceCatalog | null>(
    !initialRoute.resourceId && previous?.data && Date.now() - previous.dataUpdatedAt < 30_000
      ? previous.data
      : null
  );
  let loading = $state(true);
  let failed = $state(false);
  function readView() {
    const current =
      typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search).get("resources_view");
    return current === "cards" || current === "table" ? current : "graph";
  }
  let view = $state<"graph" | "cards" | "table">(readView());
  function switchView(next: "graph" | "cards" | "table") {
    view = next;
    const url = new URL(window.location.href);
    if (next === "graph") url.searchParams.delete("resources_view");
    else url.searchParams.set("resources_view", next);
    window.history.replaceState(window.history.state, "", url);
    currentUrl = url.href;
  }
  const table = $derived(view === "table");
  let statusFilter = $state("all");
  let createKind = $state<"group" | "host" | null>(null);
  let removingGroup = $state(false);
  function editGroup(id: string, remove = false) {
    editingGroup = id;
    removingGroup = remove;
  }
  let editingGroup = $state("");
  async function closeGroupEditor() {
    cache?.removeQueries({ queryKey: catalogKey });
    const id = editingGroup;
    editingGroup = "";
    await load();
    await tick();
    (
      content?.querySelector<HTMLButtonElement>(
        `[data-${removingGroup ? "delete" : "edit"}-group="${CSS.escape(id)}"]`
      ) ?? content?.querySelector<HTMLInputElement>("input")
    )?.focus();
  }
  let guided = $state(false);
  let createTrigger: HTMLElement | null = null;
  async function closeCreate() {
    cache?.removeQueries({ queryKey: catalogKey });
    createKind = null;
    guided = false;
    await load();
    await tick();
    createTrigger?.focus();
  }
  let content: HTMLElement | undefined;
  let request = 0;
  let controller: AbortController | null = null;
  const rows = $derived(
    catalog
      ? filterCatalogResources(catalog, route).filter((row) =>
          statusFilter === "all"
            ? true
            : statusFilter === "unknown"
              ? row.is_disabled === null
              : statusFilter === "disabled"
                ? row.is_disabled === true
                : row.is_disabled === false
        )
      : []
  );
  const statusItems = $derived([
    { value: "all", label: at("console_status_all") },
    { value: "enabled", label: at("console_rel_enabled") },
    { value: "disabled", label: at("console_rel_disabled") },
    { value: "unknown", label: at("console_rel_state_unknown") },
  ]);
  const resource = $derived(
    catalog
      ? catalogResources(catalog, route.kind).find((item) => item.id === route.resourceId)
      : undefined
  );
  function navigate(patch: Partial<ResourcesRoute>) {
    route = { ...route, ...patch };
    const url = resourcesRouteUrl(window.location.href, route, routePrefix);
    window.history.pushState(null, "", url);
    currentUrl = url.href;
  }
  async function closeDetail(refresh = false) {
    const id = route.resourceId;
    navigate({ resourceId: "" });
    if (refresh) await load();
    await tick();
    const trigger = content?.querySelector<HTMLButtonElement>(
      `[data-resource-id="${CSS.escape(id)}"] button:not(.group-name)`
    );
    (trigger ?? content?.querySelector<HTMLInputElement>("input"))?.focus();
  }
  let plans = $state.raw<GroupPlans>("loading");
  async function load() {
    const token = ++request;
    controller?.abort();
    controller = new AbortController();
    plans = "loading";
    void readGroupPlans(api, controller.signal).then((result) => {
      if (token === request) plans = result;
    });
    loading = true;
    failed = false;
    try {
      const result = unwrap(
        await api("/admin/console/resources/catalog", { signal: controller.signal })
      );
      if (token !== request) return;
      catalog = result;
      if (result.coverage === "complete") cache?.setQueryData(catalogKey, result);
      else cache?.removeQueries({ queryKey: catalogKey });
    } catch {
      if (token !== request) return;
      failed = true;
      catalog = null;
      cache?.removeQueries({ queryKey: catalogKey });
    } finally {
      if (token === request) loading = false;
    }
  }
  onMount(() => {
    void load();
    const restore = () => {
      editingGroup = "";
      view = readView();
      route = readResourcesRoute(window.location.search);
      query = route.query;
      currentUrl = window.location.href;
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  });
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<section
  class="console-resources"
  bind:this={content}
  aria-label={at("console_catalog_title")}
  aria-busy={loading}
>
  <div class="catalog-views">
    <div class="console-segments" role="group" aria-label={at("console_catalog_kind")}>
      <AdminButton
        aria-pressed={route.kind === "group"}
        onclick={() => navigate({ kind: "group", resourceId: "" })}
        >{at("console_nodes_groups")}</AdminButton
      >
      <AdminButton
        aria-pressed={route.kind === "host"}
        onclick={() => navigate({ kind: "host", resourceId: "" })}
        >{at("console_routes")}</AdminButton
      >
    </div>
    {#if catalog}
      <div
        class="catalog-views console-segments"
        role="group"
        aria-label={at("console_catalog_view")}
      >
        {#if route.kind === "group"}<AdminButton
            size="sm"
            aria-pressed={view === "graph"}
            onclick={() => switchView("graph")}>{at("console_topology_view")}</AdminButton
          >{/if}
        <AdminButton
          size="sm"
          aria-pressed={view === "cards" || (!table && route.kind === "host")}
          onclick={() => switchView("cards")}>{at("console_catalog_view_cards")}</AdminButton
        >
        <AdminButton size="sm" aria-pressed={table} onclick={() => switchView("table")}
          >{at("console_nodes_view_table")}</AdminButton
        >
      </div>
    {/if}
    <a href={resourceOperationsUrl(currentUrl, routePrefix).href} onclick={navigateConsoleLink}
      >{at("resource_ops_title")}</a
    >
  </div>
  <AdminListToolbar
    class="resource-toolbar"
    columns={1}
    total={catalog && !failed ? rows.length : undefined}
    totalLabel={at("console_catalog_known_count")}
    onsubmit={() => navigate({ query: query.trim(), resourceId: "" })}
  >
    {#snippet search()}<Input
        bind:value={query}
        maxlength={200}
        aria-label={at("console_catalog_search")}
        placeholder={at("console_catalog_search")}
      />{/snippet}
    {#snippet searchActions()}<AdminButton variant="ghost" type="submit" aria-label={at("search")}
        ><Search size={16} /></AdminButton
      >{/snippet}
    {#snippet filters()}<AdminField label={at("status")}
        ><AdminSelect
          value={statusFilter}
          ariaLabel={at("status")}
          items={statusItems}
          onValueChange={(value) => (statusFilter = value)}
        /></AdminField
      >{/snippet}
    {#snippet actions()}<AdminButton
        variant="ghost"
        size="icon"
        disabled={loading}
        onclick={load}
        aria-label={at("refresh")}
        title={at("refresh")}><RefreshCw size={16} /></AdminButton
      >
      <AdminButton
        onclick={(event) => {
          createTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
          guided = true;
          createKind = "host";
        }}>{at("protocol_publish")}</AdminButton
      >
      <AdminButton
        variant="primary"
        onclick={(event) => {
          createTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
          createKind = route.kind;
        }}
        >{at(
          route.kind === "group"
            ? "resource_ops_action_group_create"
            : "resource_ops_action_host_create"
        )}</AdminButton
      >{/snippet}
  </AdminListToolbar>

  {#if loading && !catalog}<p role="status">{at("loading")}</p>
  {:else if failed}<p role="alert">{at("console_catalog_load_failed")}</p>
  {:else if catalog}
    {#if rows.length}{#if view === "graph" && route.kind === "group"}
        <ConsoleResourceTopology
          {at}
          {catalog}
          {currentUrl}
          {routePrefix}
          {plans}
          groups={rows}
          onOpen={(resourceId) => navigate({ resourceId })}
          onEditGroup={editGroup}
        />
      {:else if table}<ConsoleResourceCatalogTable
          {plans}
          {currentUrl}
          {routePrefix}
          {catalog}
          onEditGroup={editGroup}
          {rows}
          kind={route.kind}
          {at}
          onOpen={(resourceId) => navigate({ resourceId })}
        />{:else}<ConsoleResourceCards
          {plans}
          {currentUrl}
          {routePrefix}
          onEditGroup={editGroup}
          {rows}
          {catalog}
          kind={route.kind}
          {at}
          onOpen={(resourceId) => navigate({ resourceId })}
        />{/if}
    {:else}<AdminEmptyState tone="card"
        >{at(
          catalog.coverage === "complete"
            ? "console_catalog_empty"
            : "console_catalog_no_known_matches"
        )}</AdminEmptyState
      >{/if}
    <p class="catalog-caution"><TriangleAlert size={18} />{at("console_group_caution")}</p>
    <ResourcePermissions {at} {catalog} />
    {#if route.resourceId && !resource}<p role="alert">{at("console_catalog_not_found")}</p>
      <div>
        <AdminButton onclick={() => closeDetail()}>{at("console_catalog_back")}</AdminButton>
      </div>{/if}
  {/if}
  <p class="admin-muted">{at("console_catalog_scope")}</p>
  {#if catalog}<ConsoleResourceCatalogStatus {catalog} {at} compact />{/if}
</section>
{#if resource && catalog && !createKind}{#key `${route.kind}:${resource.id}`}<ConsoleResourceDetail
      {plans}
      {api}
      {catalog}
      {resource}
      kind={route.kind}
      {at}
      {currentUrl}
      {routePrefix}
      {onOpenUserCard}
      onclose={closeDetail}
    />{/key}{/if}

{#if editingGroup}<ConsoleResourceDraftPreview
    {api}
    {at}
    {currentUrl}
    {routePrefix}
    {onOpenUserCard}
    initialCatalog={removingGroup ? (catalog ?? undefined) : undefined}
    target={{ kind: "group", id: editingGroup, remove: removingGroup }}
    onclose={closeGroupEditor}
  />{/if}

{#if createKind}<ResourceCreateDialog
    {api}
    {at}
    {guided}
    kind={createKind}
    {routePrefix}
    {onOpenUserCard}
    onclose={closeCreate}
  />{/if}

<style>
  .console-resources {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .catalog-views a {
    margin-left: auto;
    font-size: 13px;
    color: var(--accent-readable);
  }
  .catalog-views :global(.admin-btn[aria-pressed="true"]) {
    background: var(--panel);
    border-color: var(--accent);
    color: var(--accent-readable);
  }
  .catalog-caution {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 16px;
    border-radius: 8px;
    background: var(--warning-soft);
    color: var(--warning-text);
    border: 1px solid var(--warning-border);
    font-size: 13px;
  }
  .catalog-caution :global(svg) {
    flex-shrink: 0;
  }
  .catalog-views {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  p {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
