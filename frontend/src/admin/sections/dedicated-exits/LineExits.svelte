<script lang="ts">
  import { ArrowRight, Globe2, Share2, Users } from "$components/ui/icons.js";
  import Relationships from "../Relationships.svelte";
  import { onMount, onDestroy } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEmptyState,
    AdminEntityLink,
    AdminListToolbar,
    AdminSectionHeader,
    AdminTable,
    AdminViewSwitch,
  } from "$components/patterns/admin";
  import { Input } from "$components/ui";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { resourcesRouteUrl, type ResourceCatalog } from "$lib/admin/consoleResources";
  import {
    exitLines,
    matchesExit,
    type ExitLine,
    type LineExits,
    type LineNote,
  } from "$lib/admin/lineExits";
  import LineExitEditor from "./LineExitEditor.svelte";

  let {
    api,
    at,
    currentUrl,
    routePrefix,
    onOpenService,
    groupNames = $bindable(),
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    currentUrl: string;
    routePrefix: string;
    onOpenService: (id: string) => void;
    groupNames: Map<string, string>;
  } = $props();
  let view = $state<"cards" | "table">("cards");
  let query = $state("");
  let editing = $state<ExitLine | null>(null);
  let catalog = $state<ResourceCatalog | null>(null);
  let info = $state<LineExits | null>(null);
  let loading = $state(true);
  let controller: AbortController | undefined;
  const lines = $derived(catalog ? exitLines(catalog, info) : []);
  const lineId = $derived(new URL(currentUrl).searchParams.get("line_id"));
  function showAll() {
    const url = new URL(window.location.href);
    query = "";
    url.searchParams.delete("line_id");
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  const rows = $derived(
    lines.filter((row) => (!lineId || row.host.id === lineId) && matchesExit(row, query))
  );
  const partial = $derived(catalog?.coverage === "partial" || lines.some((line) => !line.complete));
  export async function reload() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    loading = true;
    const [topology, records] = await Promise.allSettled([
      api("/admin/console/resources/catalog", { signal }).then(unwrap),
      api("/admin/console/line-exits", { signal }).then(unwrap),
    ]);
    if (signal.aborted) return;
    catalog = topology.status === "fulfilled" ? topology.value : null;
    info = records.status === "fulfilled" ? records.value : null;
    groupNames = new Map(catalog?.groups.map((group) => [group.id ?? "", group.name]));
    loading = false;
  }
  onMount(() => {
    void reload();
  });
  onDestroy(() => controller?.abort());
  function saved(note: LineNote | null) {
    if (!info || !editing) return;
    info.notes = info.notes.filter((item) => item.host_id !== editing?.host.id);
    if (note) info.notes.push(note);
    editing = null;
  }
  function href(kind: "host" | "group", resourceId: string) {
    return resourcesRouteUrl(currentUrl, { kind, resourceId, query: "" }, routePrefix).href;
  }
</script>

<section aria-label={at("line_exit_title")} aria-busy={loading} class="lines">
  <AdminSectionHeader
    stackOnMobile
    title={at("line_exit_title")}
    description={at("line_exit_scope")}
  />
  <AdminListToolbar
    compact
    total={!loading && catalog && !partial ? rows.length : undefined}
    totalLabel={at("line_exit_count")}
  >
    {#snippet search()}<Input
        bind:value={query}
        aria-label={at("line_exit_search")}
        placeholder={at("line_exit_search")}
      />{/snippet}
    {#snippet actions()}
      {#if lineId}<AdminButton onclick={showAll}>{at("links_clear")}</AdminButton>{/if}
      <AdminViewSwitch
        value={view}
        ariaLabel={at("console_view_mode")}
        cardsLabel={at("console_view_cards")}
        tableLabel={at("console_view_table")}
        onchange={(value) => (view = value)}
      />
      <AdminButton disabled={loading} onclick={reload}>{at("line_exit_reload")}</AdminButton>
    {/snippet}
  </AdminListToolbar>
  {#if loading}<p role="status">{at("loading")}</p>
  {:else if !catalog}<p role="alert">{at("line_exit_failed")}</p>
  {:else}
    {#if partial}<p role="status">{at("line_exit_partial")}</p>{/if}
    {#if !info}<p role="alert">{at("line_exit_info_failed")}</p>{/if}
    {#if rows.length}
      {#if view === "cards"}
        <div class="exit-cards" aria-label={at("line_exit_title")}>
          {#each rows as row (row.host.id)}
            <article class="exit-card" data-exit-card={row.host.id} data-exit-line={row.host.id}>
              <div class="exit-path">
                <section class="path-node">
                  <span class="path-label"
                    ><Share2 size={15} aria-hidden="true" />{at("line_exit_line")}</span
                  >
                  <a class="name" href={href("host", row.host.id)} onclick={navigateConsoleLink}
                    >{row.host.name}</a
                  >
                  <div class="groups">
                    {#each row.groups as group}
                      <a href={href("group", group.id)} onclick={navigateConsoleLink}
                        >{group.name}</a
                      >
                    {:else}<span>{at(row.complete ? "line_exit_no_group" : "console_unknown")}</span
                      >{/each}
                  </div>
                  <div class="flags">
                    {#if row.host.is_disabled}<AdminBadge variant="warning"
                        >{at("console_rel_disabled")}</AdminBadge
                      >{/if}
                    {#if row.host.is_hidden}<AdminBadge>{at("console_rel_hidden")}</AdminBadge>{/if}
                  </div>
                </section>
                <ArrowRight class="path-arrow" size={19} aria-hidden="true" />
                <section class="path-node">
                  <span class="path-label"
                    ><Globe2 size={15} aria-hidden="true" />{at("line_exit_ip")}</span
                  >
                  {#if row.note?.ip_address}
                    <strong>{row.note.ip_address}</strong>
                    <small
                      >{at("line_exit_recorded", {
                        date: new Date(row.note.updated_at).toLocaleDateString(
                          document.documentElement.lang || undefined
                        ),
                      })}</small
                    >
                  {:else if !row.dedicated.length}
                    <span class="admin-muted"
                      >{at(info ? "line_exit_missing" : "console_unknown")}</span
                    >
                  {/if}
                  {#each row.dedicated as item}
                    <div class="dedicated-ip">
                      <strong>{item.ip_address}</strong>
                      <small>{item.group} · {at("line_exit_stock")}</small>
                      <AdminBadge wrap variant={item.verified ? "success" : "warning"}>
                        {at(item.verified ? "services_verified" : "services_unverified")}
                      </AdminBadge>
                    </div>
                  {/each}
                  <div class="flags">
                    {#if row.note && row.note.usage !== "unknown"}<AdminBadge wrap
                        >{at(`line_exit_${row.note.usage}`)}</AdminBadge
                      >{/if}
                    {#if row.note && row.note.network !== "unknown"}<AdminBadge wrap
                        >{at(`line_exit_${row.note.network}`)}</AdminBadge
                      >{/if}
                    {#if row.dedicated.length}<AdminBadge wrap
                        >{at("line_exit_dedicated")}</AdminBadge
                      >{/if}
                  </div>
                </section>
                <ArrowRight class="path-arrow" size={19} aria-hidden="true" />
                <section class="path-node">
                  <span class="path-label"
                    ><Users size={15} aria-hidden="true" />{at("line_exit_services")}</span
                  >
                  {#if row.services.length}
                    <details>
                      <summary
                        >{at("line_exit_owners", {
                          customers: row.customers,
                          services: row.services.length,
                        })}</summary
                      >
                      <div class="service-links">
                        {#each row.services as service}
                          <AdminEntityLink
                            label={service.customer_name}
                            secondary={service.name}
                            title={at("console_service_detail")}
                            onclick={() => onOpenService(service.service_id)}
                          />
                        {/each}
                      </div>
                    </details>
                  {:else}
                    <span class="admin-muted"
                      >{at(info && row.complete ? "line_exit_none" : "console_unknown")}</span
                    >
                  {/if}
                </section>
              </div>
              <footer>
                <Relationships
                  {api}
                  {at}
                  {routePrefix}
                  target={{ kind: "host", id: row.host.id }}
                />
                <AdminButton size="sm" disabled={!info} onclick={() => (editing = row)}
                  >{at(row.note ? "line_exit_edit" : "line_exit_add")}</AdminButton
                >
              </footer>
            </article>
          {/each}
        </div>
      {:else}
        <AdminTable minWidth="650px">
          <thead
            ><tr
              >{#each ["line_exit_line", "line_exit_ip", "line_exit_usage", "line_exit_services", "actions"] as key}<th
                  >{at(key)}</th
                >{/each}</tr
            ></thead
          >
          <tbody>
            {#each rows as row (row.host.id)}
              <tr data-exit-line={row.host.id}>
                <td data-label={at("line_exit_line")}>
                  <div class="stack">
                    <a class="name" href={href("host", row.host.id)} onclick={navigateConsoleLink}
                      >{row.host.name}</a
                    >
                    <div class="groups">
                      {#each row.groups as group}
                        <a href={href("group", group.id)} onclick={navigateConsoleLink}
                          >{group.name}</a
                        >
                      {:else}<span
                          >{at(row.complete ? "line_exit_no_group" : "console_unknown")}</span
                        >{/each}
                    </div>
                    {#if row.host.is_disabled}<AdminBadge variant="warning"
                        >{at("console_rel_disabled")}</AdminBadge
                      >{/if}
                    {#if row.host.is_hidden}<AdminBadge>{at("console_rel_hidden")}</AdminBadge>{/if}
                  </div>
                </td>
                <td data-label={at("line_exit_ip")}>
                  <div class="stack">
                    {#if row.note?.ip_address}
                      <strong>{row.note.ip_address}</strong>
                      <small
                        >{at("line_exit_recorded", {
                          date: new Date(row.note.updated_at).toLocaleDateString(
                            document.documentElement.lang || undefined
                          ),
                        })}</small
                      >
                    {:else if !row.dedicated.length}<span class="admin-muted"
                        >{at(info ? "line_exit_missing" : "console_unknown")}</span
                      >{/if}
                    {#each row.dedicated as item}
                      <span>{item.ip_address}</span>
                      <small
                        >{item.group} · {at("line_exit_stock")} · {at(
                          item.verified ? "services_verified" : "services_unverified"
                        )}</small
                      >
                    {/each}
                  </div>
                </td>
                <td data-label={at("line_exit_usage")}>
                  <div class="stack">
                    {#if row.note && row.note.usage !== "unknown"}<AdminBadge wrap
                        >{at(`line_exit_${row.note.usage}`)}</AdminBadge
                      >{/if}
                    {#if row.note && row.note.network !== "unknown"}<span
                        >{at(`line_exit_${row.note.network}`)}</span
                      >{/if}
                    {#if row.dedicated.length}<AdminBadge wrap
                        >{at("line_exit_dedicated")}</AdminBadge
                      >
                    {:else if !row.note || (row.note.network === "unknown" && row.note.usage === "unknown")}<span
                        class="admin-muted">—</span
                      >{/if}
                  </div>
                </td>
                <td data-label={at("line_exit_services")}>
                  {#if row.services.length}
                    <details>
                      <summary
                        >{at("line_exit_owners", {
                          customers: row.customers,
                          services: row.services.length,
                        })}</summary
                      >
                      <div class="stack">
                        {#each row.services as service}
                          <AdminEntityLink
                            label={service.customer_name}
                            secondary={service.name}
                            title={at("console_service_detail")}
                            onclick={() => onOpenService(service.service_id)}
                          />
                        {/each}
                      </div>
                    </details>
                  {:else}<span class="admin-muted"
                      >{at(info && row.complete ? "line_exit_none" : "console_unknown")}</span
                    >{/if}
                </td>
                <td data-label={at("actions")}
                  ><Relationships
                    {api}
                    {at}
                    {routePrefix}
                    target={{ kind: "host", id: row.host.id }}
                  />
                  <AdminButton size="sm" disabled={!info} onclick={() => (editing = row)}
                    >{at(row.note ? "line_exit_edit" : "line_exit_add")}</AdminButton
                  ></td
                >
              </tr>
            {/each}
          </tbody>
        </AdminTable>
      {/if}
    {:else if !partial}
      <AdminEmptyState tone="card"
        >{at(query.trim() || lineId ? "line_exit_no_match" : "line_exit_empty")}</AdminEmptyState
      >
    {/if}
  {/if}
</section>
{#if editing}<LineExitEditor
    {api}
    {at}
    line={editing}
    onclose={() => (editing = null)}
    onsaved={saved}
  />{/if}

<style>
  .lines,
  .stack {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .exit-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr));
    gap: 14px;
    min-width: 0;
  }
  .exit-card {
    display: grid;
    gap: 16px;
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--admin-border);
    border-radius: 12px;
    background: var(--admin-card-bg);
    box-shadow: var(--admin-card-shadow);
  }
  .exit-path {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: stretch;
    gap: 12px;
    min-width: 0;
  }
  .path-node {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 7px;
    min-width: 0;
    min-height: 132px;
    padding: 12px;
    border: 1px solid var(--admin-border);
    border-radius: 10px;
    background: var(--admin-surface-2);
    overflow-wrap: anywhere;
  }
  .path-node:nth-of-type(2) {
    background: var(--panel);
    border-color: var(--admin-border-strong);
  }
  .path-node:nth-of-type(2) strong {
    color: var(--accent-readable);
    font-variant-numeric: tabular-nums;
  }
  .path-node:last-of-type .path-label :global(svg) {
    color: var(--info);
  }
  .path-label :global(svg) {
    color: var(--accent);
    flex-shrink: 0;
  }
  .path-label {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--admin-muted);
    font-size: 12px;
  }
  .exit-path :global(.path-arrow) {
    align-self: center;
    flex: 0 0 auto;
    color: var(--accent-readable, var(--accent));
  }
  .flags,
  .groups {
    display: flex;
    flex-wrap: wrap;
    gap: 5px 8px;
    min-width: 0;
  }
  .dedicated-ip {
    display: grid;
    justify-items: start;
    gap: 4px;
    min-width: 0;
  }
  .service-links {
    display: grid;
    gap: 8px;
    max-height: 180px;
    overflow: auto;
  }
  .exit-card footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--admin-border);
  }
  .exit-card footer :global(.admin-btn) {
    min-height: 40px;
  }
  .stack {
    gap: 5px;
    justify-items: start;
    overflow-wrap: anywhere;
  }
  .groups {
    display: flex;
    gap: 4px 10px;
    flex-wrap: wrap;
  }
  .groups,
  small {
    color: var(--admin-muted);
    font-size: 12px;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  .name {
    color: var(--admin-text);
    font-weight: 600;
  }
  summary,
  a:hover {
    color: var(--accent);
    cursor: pointer;
  }
  a:hover {
    text-decoration: underline;
  }
  .path-node summary {
    font-size: 14px;
    line-height: 1.6;
    font-weight: 550;
    text-wrap: balance;
  }
  .path-node details {
    min-width: 0;
    max-width: 100%;
  }
  details[open] summary {
    margin-bottom: 10px;
  }
  details .stack {
    max-height: 260px;
    overflow: auto;
    padding: 3px;
  }
  p {
    margin: 0;
    color: var(--warning);
  }
  @media (max-width: 720px) {
    .stack {
      justify-items: end;
      text-align: end;
    }
    .groups {
      justify-content: end;
    }
    .exit-path {
      grid-template-columns: minmax(0, 1fr);
    }
    .path-node {
      min-height: 0;
      justify-items: stretch;
    }
    :global(.path-arrow) {
      justify-self: center;
      transform: rotate(90deg);
    }
    .exit-card footer :global(.admin-btn) {
      min-height: 44px;
    }
  }
</style>
