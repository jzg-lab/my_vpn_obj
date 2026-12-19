<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEmptyState,
    AdminListToolbar,
    AdminPagination,
    AdminTable,
    AdminSectionHeader,
    AdminViewSwitch,
  } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi.js";
  import type { DedicatedExit, ServiceTranslate } from "$lib/admin/servicePlans.js";
  import LineExits from "./dedicated-exits/LineExits.svelte";
  import ExitEvidenceDialog from "./services/ExitEvidenceDialog.svelte";
  import DedicatedExitEditor from "./services/DedicatedExitEditor.svelte";
  import ConsoleServiceDetail from "./services/ConsoleServiceDetail.svelte";
  import DedicatedExitOwnership from "./dedicated-exits/DedicatedExitOwnership.svelte";
  import { exitHasHold } from "./dedicated-exits/availability";
  import {
    dedicatedExitsUrl,
    readDedicatedExitsRoute,
    type DedicatedExitsRoute,
  } from "./dedicated-exits/navigation";
  let {
    api,
    at,
    routePrefix = "",
    onOpenUserCard,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    routePrefix?: string;
    onOpenUserCard: (id: unknown) => void;
  } = $props();
  let route = $state(
    readDedicatedExitsRoute(typeof window === "undefined" ? "" : window.location.search)
  );
  let currentUrl = $state(
    typeof window === "undefined" ? "http://localhost/admin/dedicated-exits" : window.location.href
  );
  let view = $state<"cards" | "table">(
    new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get(
      "exits_view"
    ) === "table"
      ? "table"
      : "cards"
  );
  let exits = $state<DedicatedExit[]>([]);
  let total = $state<number | undefined>();
  let loadedPage = $state<number | null>(null);
  const page = $derived(route.page);
  let loading = $state(true);
  let failed = $state(false);
  const selected = $derived(
    loadedPage === page ? exits.find((resource) => resource.id === route.exitId) : undefined
  );
  let groupNames = $state(new Map<string, string>());
  let lines: LineExits | undefined;
  let inventory: HTMLElement | undefined;
  let editorOpen = $state(false);
  let request = 0;
  let controller: AbortController | null = null;
  function navigate(patch: Partial<DedicatedExitsRoute>, replace = false) {
    route = { ...route, ...patch };
    const url = dedicatedExitsUrl(window.location.href, route, routePrefix);
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    currentUrl = url.href;
  }
  function openService(serviceId: string) {
    navigate({ serviceId });
  }
  function changeView(next: "cards" | "table") {
    view = next;
    const url = new URL(window.location.href);
    if (next === "table") url.searchParams.set("exits_view", "table");
    else url.searchParams.delete("exits_view");
    window.history.replaceState(window.history.state, "", url);
    currentUrl = url.href;
  }
  async function closeEvidence() {
    const exitId = route.exitId;
    navigate({ exitId: "", auditPage: 0 });
    void lines?.reload();
    await load(page);
    await tick();
    const trigger = inventory?.querySelector<HTMLButtonElement>(
      `[data-exit-id="${CSS.escape(exitId)}"] button`
    );
    (trigger ?? inventory)?.focus();
  }
  async function closeService() {
    const serviceId = route.serviceId;
    navigate({ serviceId: "" });
    if (route.exitId) return;
    await tick();
    const trigger = inventory?.querySelector<HTMLAnchorElement>(
      `[data-service-id="${CSS.escape(serviceId)}"]`
    );
    (trigger ?? inventory)?.focus();
  }
  async function load(currentPage: number) {
    const id = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    failed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/dedicated-exits">(
            `/admin/dedicated-exits?limit=25&offset=${currentPage * 25}`
          ),
          { signal: controller.signal }
        )
      );
      if (id === request) {
        total = result.total;
        if (currentPage > 0 && currentPage * 25 >= result.total) {
          navigate({ page: Math.max(0, Math.ceil(result.total / 25) - 1) }, true);
          return;
        }
        exits = result.exits;
        loadedPage = currentPage;
      }
    } catch {
      if (id === request) failed = true;
    } finally {
      if (id === request) loading = false;
    }
  }
  $effect(() => {
    void load(page);
  });
  onMount(() => {
    const restore = () => {
      route = readDedicatedExitsRoute(window.location.search);
      currentUrl = window.location.href;
      view =
        new URLSearchParams(window.location.search).get("exits_view") === "table"
          ? "table"
          : "cards";
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  });
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<LineExits
  bind:this={lines}
  bind:groupNames
  {api}
  {at}
  {routePrefix}
  {currentUrl}
  onOpenService={openService}
/>
<section bind:this={inventory} class="exits" aria-busy={loading} tabindex="-1">
  <AdminSectionHeader
    stackOnMobile
    title={at("line_exit_stock")}
    description={at("line_exit_stock_hint")}
  />
  <AdminListToolbar {total} totalLabel={at("services_exits_count")}>
    {#snippet actions()}<AdminButton disabled={loading} onclick={() => load(page)}
        >{at("refresh")}</AdminButton
      ><AdminButton
        variant="primary"
        onclick={() => {
          editorOpen = true;
        }}>{at("services_new_exit")}</AdminButton
      ><AdminViewSwitch
        value={view}
        ariaLabel={at("console_view_mode")}
        cardsLabel={at("console_view_cards")}
        tableLabel={at("console_view_table")}
        onchange={changeView}
      />{/snippet}
  </AdminListToolbar>

  {#if failed}<p role="alert">{at("services_request_failed")}</p>{:else if loading}<p role="status">
      {at("loading")}
    </p>{:else if !exits.length}<AdminEmptyState tone="card"
      >{at("services_no_exits")}</AdminEmptyState
    >{:else}
    {#if view === "cards"}
      <div class="dedicated-exit-grid" aria-label={at("services_exits_title")}>
        {#each exits as resource (resource.id)}
          <article class="dedicated-exit-card" data-exit-id={resource.id}>
            <header>
              <div class="dedicated-exit-identity">
                <h3>{resource.label}</h3>
                <strong>{resource.ip_address}</strong>
              </div>
              <AdminBadge
                variant={exitHasHold(resource) || resource.service_id
                  ? "muted"
                  : resource.enabled
                    ? "success"
                    : "muted"}
                >{at(
                  exitHasHold(resource)
                    ? "services_exit_held"
                    : resource.service_id
                      ? "services_allocated"
                      : resource.reclaim_pending
                        ? "services_exit_waiting_reclaim"
                        : resource.enabled
                          ? "services_available"
                          : "services_disabled"
                )}</AdminBadge
              >
            </header>
            <div class="dedicated-exit-facts">
              <div>
                <span>{at("services_pool")}</span>
                <strong>{resource.resource_pool}</strong>
              </div>
              <div>
                <span>{at("services_verification")}</span>
                <AdminBadge wrap variant={resource.verified_at ? "success" : "warning"}
                  >{at(
                    resource.verified_at ? "services_verified" : "services_unverified"
                  )}</AdminBadge
                >
              </div>
              {#if groupNames.has(resource.squad_uuid)}
                <div class="dedicated-exit-group">
                  <span>{at("console_nodes_groups")}</span>
                  <strong>{groupNames.get(resource.squad_uuid)}</strong>
                </div>
              {/if}
            </div>
            <div class="dedicated-exit-owner">
              <span>{at("services_service_id")}</span>
              <DedicatedExitOwnership
                {resource}
                {currentUrl}
                {routePrefix}
                {at}
                onOpenService={openService}
              />
            </div>
            <footer>
              <AdminButton size="sm" onclick={() => navigate({ exitId: resource.id, auditPage: 0 })}
                >{at("services_exit_evidence")}</AdminButton
              >
            </footer>
          </article>
        {/each}
      </div>
    {:else}
      <AdminTable
        ><thead
          ><tr
            >{#each ["services_exit_label", "services_exit_ip", "services_pool", "services_allocation", "services_verification", "services_service_id", "services_exit_evidence"] as key}<th
                >{at(key)}</th
              >{/each}</tr
          ></thead
        ><tbody>
          {#each exits as resource (resource.id)}<tr data-exit-id={resource.id}>
              <td data-label={at("services_exit_label")}
                >{resource.label}
                {#if groupNames.has(resource.squad_uuid)}<small class="admin-muted"
                    >{groupNames.get(resource.squad_uuid)}</small
                  >{/if}</td
              >
              <td data-label={at("services_exit_ip")}>{resource.ip_address}</td>
              <td data-label={at("services_pool")}>{resource.resource_pool}</td>
              <td data-label={at("services_allocation")}
                ><AdminBadge
                  wrap
                  variant={exitHasHold(resource) || resource.service_id
                    ? "muted"
                    : resource.enabled
                      ? "success"
                      : "muted"}
                  >{at(
                    exitHasHold(resource)
                      ? "services_exit_held"
                      : resource.service_id
                        ? "services_allocated"
                        : resource.reclaim_pending
                          ? "services_exit_waiting_reclaim"
                          : resource.enabled
                            ? "services_available"
                            : "services_disabled"
                  )}</AdminBadge
                ></td
              >
              <td data-label={at("services_verification")}
                >{at(resource.verified_at ? "services_verified" : "services_unverified")}</td
              >
              <td data-label={at("services_service_id")}
                ><DedicatedExitOwnership
                  {resource}
                  {currentUrl}
                  {routePrefix}
                  {at}
                  onOpenService={openService}
                /></td
              >
              <td data-label={at("services_exit_evidence")}
                ><AdminButton
                  size="sm"
                  onclick={() => navigate({ exitId: resource.id, auditPage: 0 })}
                  >{at("services_exit_evidence")}</AdminButton
                ></td
              >
            </tr>{/each}
        </tbody></AdminTable
      >
    {/if}
  {/if}
  {#if total !== undefined && total > 25}<AdminPagination
      {page}
      pageCount={Math.ceil(total / 25)}
      {total}
      disabled={loading || failed}
      onPageChange={(value) => {
        navigate({ page: value, exitId: "", auditPage: 0 });
      }}
      prevLabel={at("services_previous")}
      nextLabel={at("services_next")}
      pageLabel={at("services_page")}
      ofLabel={at("services_of")}
      totalLabel={at("services_exits_count")}
      jumpLabel={at("services_page")}
      jumpAriaLabel={at("services_go_page")}
      goLabel={at("services_go_page")}
    />{/if}
</section>
{#if editorOpen}<DedicatedExitEditor
    {api}
    {at}
    onclose={() => {
      editorOpen = false;
    }}
    onsaved={() => {
      editorOpen = false;
      void lines?.reload();
      void load(page);
    }}
  />{/if}

{#if !loading && !failed && loadedPage === page && route.exitId && !selected}<p role="alert">
    {at("services_exit_unavailable")}
  </p>
  <AdminButton onclick={closeEvidence}>{at("close")}</AdminButton>{/if}
{#if selected}{#key selected.id}<ExitEvidenceDialog
      {api}
      {at}
      resource={selected}
      open={!route.serviceId}
      {currentUrl}
      {routePrefix}
      page={route.auditPage}
      onPageChange={(auditPage, replace) => navigate({ auditPage }, replace)}
      onOpenService={openService}
      onclose={closeEvidence}
      onsaved={closeEvidence}
    />{/key}{/if}

{#if route.serviceId}<ConsoleServiceDetail
    {api}
    {at}
    serviceId={route.serviceId}
    {routePrefix}
    {onOpenUserCard}
    onclose={closeService}
    ondeletion={() => {
      navigate({ serviceId: "", exitId: "", auditPage: 0 });
      void lines?.reload();
      void load(page);
    }}
  />{/if}

<style>
  .exits {
    display: grid;
    margin-top: 28px;
    min-width: 0;
    gap: 12px;
  }
  .dedicated-exit-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: 14px;
    min-width: 0;
  }
  .dedicated-exit-card {
    display: grid;
    align-content: start;
    gap: 14px;
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--admin-border);
    border-radius: 12px;
    background: var(--admin-card-bg);
    box-shadow: var(--admin-card-shadow);
    overflow-wrap: anywhere;
  }
  .dedicated-exit-card > header,
  .dedicated-exit-card > footer {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
  }
  .dedicated-exit-identity {
    display: grid;
    gap: 5px;
    min-width: 0;
  }
  .dedicated-exit-identity h3 {
    margin: 0;
    font-size: 16px;
    line-height: 1.35;
  }
  .dedicated-exit-identity strong {
    color: var(--accent-readable, var(--admin-text));
    font-size: 19px;
    font-variant-numeric: tabular-nums;
  }
  .dedicated-exit-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    padding: 12px;
    border-radius: 9px;
    background: var(--admin-surface-2);
  }
  .dedicated-exit-facts > div,
  .dedicated-exit-owner {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 5px;
    min-width: 0;
  }
  .dedicated-exit-facts span,
  .dedicated-exit-owner > span {
    color: var(--admin-muted);
    font-size: 12px;
  }
  .dedicated-exit-group {
    grid-column: 1 / -1;
  }
  .dedicated-exit-owner {
    padding-top: 2px;
  }
  .dedicated-exit-card > footer {
    align-items: center;
    padding-top: 12px;
    border-top: 1px solid var(--admin-border);
  }
  .dedicated-exit-card > footer :global(.admin-btn) {
    min-height: 40px;
  }
  small {
    display: block;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
  }
  @media (max-width: 480px) {
    .dedicated-exit-facts {
      padding: 10px;
      gap: 10px;
    }
  }
</style>
