<script lang="ts">
  import { Tag, Blocks, Globe2 } from "$components/ui/icons.js";
  import Relationships from "./Relationships.svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import GroupLink from "./nodes/GroupLink.svelte";
  import { catalogResources, type ResourceCatalog } from "$lib/admin/consoleResources";
  import { resourceRelations } from "$lib/admin/resourceRelations";
  import CatalogNodeLinks from "./nodes/CatalogNodeLinks.svelte";
  import { consumeConsoleAction } from "$lib/admin/consoleNavigation";
  import { planPageSize } from "$lib/admin/groupPlans";
  import { onMount, onDestroy, tick } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEmptyState,
    AdminListToolbar,
    AdminPagination,
    AdminTable,
    AdminViewSwitch,
  } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi.js";
  import {
    serviceBytes,
    serviceErrorKey,
    type ServicePlan,
    type ServiceTranslate,
  } from "$lib/admin/servicePlans.js";
  import ServicePlanEditor from "./services/ServicePlanEditor.svelte";

  let {
    api,
    at,
    routePrefix = "",
  }: { routePrefix?: string; api: ApiClient["api"]; at: ServiceTranslate } = $props();
  let plans = $state<ServicePlan[]>([]);
  let total = $state(0);
  const initial = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  function readPage(params: URLSearchParams) {
    const value = Number(params.get("plans_page"));
    return !params.has("plan_id") && Number.isInteger(value) && value > 0 && value <= 40000
      ? value
      : 0;
  }
  let page = $state(readPage(initial));
  let focused = $state(initial.get("focus_plan") ?? "");
  let content: HTMLElement | undefined;
  function changePage(value: number, showArchive = archived) {
    planId = "";
    page = value;
    archived = showArchive;
    focused = "";
    const url = new URL(window.location.href);
    url.searchParams.delete("plan_id");
    url.searchParams.delete("plan_archive");
    url.searchParams.delete("focus_plan");
    if (page) url.searchParams.set("plans_page", String(page));
    else url.searchParams.delete("plans_page");
    if (archived) url.searchParams.set("plans_archived", "1");
    else url.searchParams.delete("plans_archived");
    window.history.replaceState(window.history.state, "", url);
  }
  let loading = $state(false);
  let failed = $state(false);
  let editing = $state<ServicePlan | null>(null);
  let editorOpen = $state(false);
  onMount(() => {
    if (consumeConsoleAction("create-plan")) editorOpen = true;
  });
  let planId = $state(initial.get("plan_id") ?? "");
  let archived = $state(
    initial.get(initial.has("plan_id") ? "plan_archive" : "plans_archived") === "1"
  );
  onMount(() => {
    function readTarget() {
      const params = new URLSearchParams(window.location.search);
      view = params.get("plans_view") === "table" ? "table" : "cards";
      planId = params.get("plan_id") ?? "";
      archived = params.get(planId ? "plan_archive" : "plans_archived") === "1";
      focused = params.get("focus_plan") ?? "";
      page = readPage(params);
    }
    window.addEventListener("popstate", readTarget);
    return () => window.removeEventListener("popstate", readTarget);
  });
  let view = $state<"cards" | "table">(initial.get("plans_view") === "table" ? "table" : "cards");
  function changeView(value: "cards" | "table") {
    view = value;
    const url = new URL(window.location.href);
    if (value === "table") url.searchParams.set("plans_view", "table");
    else url.searchParams.delete("plans_view");
    window.history.replaceState(window.history.state, "", url);
  }
  let action = $state<"archive" | "restore" | "delete">("archive");
  let target = $state<ServicePlan | null>(null);
  let busy = $state(false);
  let operationError = $state("");
  function confirmAction(plan: ServicePlan, next: typeof action) {
    action = next;
    target = plan;
    operationError = "";
  }
  async function applyAction() {
    if (!target || busy) return;
    busy = true;
    try {
      unwrap(
        await api(
          builtApiPath<"/api/admin/service-plans/{plan_id}/lifecycle">(
            `/admin/service-plans/${target.id}/lifecycle`
          ),
          {
            method: "POST",
            body: JSON.stringify({ action, expected_revision: target.revision }),
          }
        )
      );
      target = null;
      await load(page);
    } catch (failure) {
      operationError = serviceErrorKey(failure);
    } finally {
      busy = false;
    }
  }
  const currentUrl = $derived.by(() => {
    void view;
    const url = new URL(typeof window === "undefined" ? "http://localhost" : window.location.href);
    url.searchParams.delete("focus_plan");
    url.searchParams.delete("action");
    url.searchParams.delete("nodes_view");
    url.searchParams.set("plans_page", String(page));
    if (archived) url.searchParams.set("plans_archived", "1");
    else url.searchParams.delete("plans_archived");
    return url.href;
  });
  let catalog = $state.raw<ResourceCatalog | null>(null);
  let catalogFailed = $state(false);
  let controller: AbortController | undefined;
  const groups = $derived(catalog ? catalogResources(catalog, "group") : []);
  const groupIndex = $derived.by(() => {
    const result = new Map<string, ReturnType<typeof resourceRelations>>();
    if (catalog) {
      const ids = new Set(plans.flatMap((plan) => plan.terms.squad_uuids));
      for (const group of groups) {
        if (ids.has(group.id)) result.set(group.id, resourceRelations(catalog, group));
      }
    }
    return result;
  });
  async function loadResources(signal: AbortSignal) {
    try {
      const result = unwrap(await api("/admin/console/resources/catalog", { signal }));
      if (!signal.aborted) catalog = result;
    } catch {
      if (!signal.aborted) catalogFailed = true;
    }
  }
  onDestroy(() => {
    request++;
    controller?.abort();
  });
  let request = 0;
  async function load(currentPage: number) {
    const id = ++request;
    controller?.abort();
    controller = new AbortController();
    catalog = null;
    catalogFailed = false;
    loading = true;
    failed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/service-plans">(
            `/admin/service-plans?limit=${planPageSize}&offset=${currentPage * planPageSize}&archived=${archived}${planId ? "&plan_id=" + encodeURIComponent(planId) : ""}`
          ),
          { signal: controller.signal }
        )
      );
      if (id === request) {
        plans = result.plans;
        total = result.total;
        if (result.plans.some((plan) => plan.terms.resource_type === "shared")) {
          void loadResources(controller.signal);
        }
        if (currentPage && currentPage * planPageSize >= total)
          changePage(Math.max(0, Math.ceil(total / planPageSize) - 1));
        else if (focused)
          void tick().then(() => content?.querySelector<HTMLElement>(".focused-plan")?.focus());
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
</script>

{#snippet planScope(plan: ServicePlan)}
  <div class="scope">
    {#if plan.terms.resource_type === "dedicated"}
      <strong>{plan.terms.resource_pool || at("console_unknown")}</strong>
      <small>{at("services_pool")}</small>
    {:else}
      {#each plan.terms.squad_uuids as id (id)}
        {@const group = groups.find((item) => item.id === id)}
        {@const links = groupIndex.get(id)}
        <div class="scope-group">
          {#if !catalog && !catalogFailed}
            {at("loading")}
          {:else}
            <GroupLink
              {id}
              name={group?.name ?? null}
              {currentUrl}
              {routePrefix}
              distinguish={groups.some((other) => other.id !== id && other.name === group?.name)}
            />
            {#if catalog && links}
              <CatalogNodeLinks
                {catalog}
                nodes={links.nodes}
                complete={links.complete}
                {at}
                {currentUrl}
                {routePrefix}
              />
              {#if !links.complete && links.nodes.length}<small>{at("console_rel_partial")}</small
                >{/if}
            {:else if !catalogFailed}<small>{at("console_group_unknown")}</small>{/if}
          {/if}
        </div>
      {:else}
        {at("console_nodes_no_known_groups")}
      {/each}
    {/if}
  </div>
{/snippet}

<section class="service-plans" bind:this={content} aria-busy={loading}>
  <AdminListToolbar {total} totalLabel={at("services_plans_count")}>
    {#snippet actions()}
      {#if planId}<AdminButton onclick={() => changePage(0)}>{at("links_clear")}</AdminButton>{/if}
      <AdminButton
        onclick={() => {
          changePage(0, !archived);
        }}>{at(archived ? "plans_current" : "plans_archived")}</AdminButton
      >
      <AdminButton disabled={loading} onclick={() => load(page)}>{at("refresh")}</AdminButton>
      <AdminViewSwitch
        value={view}
        ariaLabel={at("console_view_mode")}
        cardsLabel={at("console_view_cards")}
        tableLabel={at("console_view_table")}
        onchange={changeView}
      />
      <AdminButton
        variant="primary"
        onclick={() => {
          editing = null;
          editorOpen = true;
        }}>{at("services_new_plan")}</AdminButton
      >
    {/snippet}
  </AdminListToolbar>
  <p class="admin-muted">{at("services_snapshot_hint")}</p>
  {#if catalogFailed}<p role="status">{at("console_group_unknown")}</p>{/if}
  {#if failed}<p role="alert">{at("services_request_failed")}</p>
  {:else if loading}<p role="status">{at("loading")}</p>
  {:else if !plans.length}<AdminEmptyState tone="card">{at("services_no_plans")}</AdminEmptyState>
  {:else}
    {#if view === "cards"}
      <div class="plan-cards" aria-label={at("services_plans_title")}>
        {#each plans as plan (plan.id)}
          <article
            class="plan-card"
            class:focused-plan={focused === plan.id}
            data-plan-card={plan.id}
            tabindex="-1"
          >
            <header class="plan-card-head">
              <span class="plan-symbol" class:dedicated={plan.terms.resource_type === "dedicated"}>
                {#if plan.terms.resource_type === "dedicated"}<Globe2
                    size={20}
                    aria-hidden="true"
                  />{:else}<Blocks size={20} aria-hidden="true" />{/if}
              </span>
              <div class="plan-name">
                <strong>{plan.terms.name}</strong>
                <small>
                  {at(`services_${plan.terms.resource_type}`)} · {at("services_revision", {
                    revision: plan.revision,
                  })}
                </small>
              </div>
              <AdminBadge variant={plan.enabled ? "success" : "muted"}>
                {at(
                  archived
                    ? "plans_status_archived"
                    : plan.enabled
                      ? "services_enabled"
                      : "services_disabled"
                )}
              </AdminBadge>
            </header>
            {#if plan.terms.description}<p class="plan-description">
                {plan.terms.description}
              </p>{/if}
            <div class="plan-facts">
              <div class="plan-quota">
                <span>{at(`services_${plan.terms.traffic_rule}`)}</span>
                <strong>{serviceBytes(plan.terms.quota_bytes)}</strong>
              </div>
              <div class="plan-price">
                <strong>{plan.terms.price} {plan.terms.currency}</strong>
                <span>{at("console_plan_days", { days: plan.terms.validity_days })}</span>
              </div>
            </div>
            <div class="plan-resource-relationship">
              <span class="plan-scope-label"
                ><Tag size={14} aria-hidden="true" />{at("console_plan_scope")}</span
              >
              {@render planScope(plan)}
            </div>
            <footer class="plan-card-actions">
              <Relationships {api} {at} {routePrefix} target={{ kind: "plan", id: plan.id }} />
              {#if !archived}<AdminButton
                  size="sm"
                  onclick={() => {
                    editing = plan;
                    editorOpen = true;
                  }}>{at("services_edit_plan")}</AdminButton
                >{/if}
              <AdminButton
                size="sm"
                onclick={() => confirmAction(plan, archived ? "restore" : "archive")}
                >{at(archived ? "plans_restore" : "plans_archive")}</AdminButton
              >
              <AdminButton
                size="sm"
                variant="dangerSoft"
                onclick={() => confirmAction(plan, "delete")}>{at("plans_delete")}</AdminButton
              >
            </footer>
          </article>
        {/each}
      </div>
    {:else}
      <AdminTable>
        <thead
          ><tr>
            {#each ["services_name", "console_plan_scope", "services_quota", "services_price", "status", "actions"] as key}
              <th>{at(key)}</th>
            {/each}
          </tr></thead
        >
        <tbody
          >{#each plans as plan (plan.id)}
            <tr
              class:focused-plan={focused === plan.id}
              tabindex={focused === plan.id ? -1 : undefined}
            >
              <td data-label={at("services_name")}
                ><div class="plan-name">
                  <strong>{plan.terms.name}</strong>
                  <small
                    >{at(`services_${plan.terms.resource_type}`)} · {at("services_revision", {
                      revision: plan.revision,
                    })}</small
                  >
                </div></td
              >
              <td data-label={at("console_plan_scope")}>{@render planScope(plan)}</td>
              <td data-label={at("services_quota")}>
                <div>
                  <strong>{serviceBytes(plan.terms.quota_bytes)}</strong>
                  <small>{at(`services_${plan.terms.traffic_rule}`)}</small>
                </div>
              </td>
              <td data-label={at("services_price")}
                ><div>
                  {plan.terms.price}
                  {plan.terms.currency}
                  <small>{at("console_plan_days", { days: plan.terms.validity_days })}</small>
                </div>
              </td>
              <td data-label={at("status")}
                ><AdminBadge variant={plan.enabled ? "success" : "muted"}
                  >{at(
                    archived
                      ? "plans_status_archived"
                      : plan.enabled
                        ? "services_enabled"
                        : "services_disabled"
                  )}</AdminBadge
                ></td
              >
              <td data-label={at("actions")}
                ><div class="plan-actions">
                  <Relationships {api} {at} {routePrefix} target={{ kind: "plan", id: plan.id }} />
                  {#if !archived}<AdminButton
                      size="sm"
                      onclick={() => {
                        editing = plan;
                        editorOpen = true;
                      }}>{at("services_edit_plan")}</AdminButton
                    >{/if}
                  <AdminButton
                    size="sm"
                    onclick={() => confirmAction(plan, archived ? "restore" : "archive")}
                    >{at(archived ? "plans_restore" : "plans_archive")}</AdminButton
                  >
                  <AdminButton
                    size="sm"
                    variant="dangerSoft"
                    onclick={() => confirmAction(plan, "delete")}>{at("plans_delete")}</AdminButton
                  >
                </div></td
              >
            </tr>{/each}</tbody
        >
      </AdminTable>
    {/if}
  {/if}
  {#if total > planPageSize}<AdminPagination
      {page}
      pageCount={Math.ceil(total / planPageSize)}
      {total}
      disabled={loading}
      onPageChange={(value) => {
        changePage(value);
      }}
      prevLabel={at("services_previous")}
      nextLabel={at("services_next")}
      pageLabel={at("services_page")}
      ofLabel={at("services_of")}
      totalLabel={at("services_plans_count")}
      jumpLabel={at("services_page")}
      jumpAriaLabel={at("services_go_page")}
      goLabel={at("services_go_page")}
    />{/if}
</section>
{#if editorOpen}<ServicePlanEditor
    {api}
    {at}
    plan={editing}
    onclose={() => {
      editorOpen = false;
    }}
    onsaved={() => {
      editorOpen = false;
      if (!editing && (archived || page !== 0)) {
        changePage(0, false);
      } else void load(page);
    }}
  />{/if}

{#if target}
  <Dialog
    open
    portal
    class="admin-dialog"
    title={at(`plans_${action}`) + " · " + target.terms.name}
    description={at(`plans_${action}_hint`)}
    closeLabel={at("close")}
    onclose={() => {
      if (!busy) target = null;
    }}
  >
    {#if operationError}<p role="alert">{at(operationError)}</p>{/if}
    <div class="admin-dialog-actions">
      <AdminButton disabled={busy} onclick={() => (target = null)}>{at("cancel")}</AdminButton>
      <AdminButton
        variant={action === "restore" ? "primary" : "danger"}
        disabled={busy}
        onclick={applyAction}>{at(`plans_${action}`)}</AdminButton
      >
    </div>
  </Dialog>
{/if}

<style>
  .focused-plan {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
    background: color-mix(in srgb, var(--accent) 6%, var(--admin-surface));
  }
  .plan-name,
  .scope {
    overflow-wrap: anywhere;
    white-space: normal;
    min-width: 0;
  }
  .plan-name strong {
    font-size: 15px;
  }
  .scope {
    max-width: 320px;
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 6px;
  }
  .plan-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .service-plans {
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    display: grid;
    gap: 16px;
  }
  .plan-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 370px), 1fr));
    gap: 16px;
    min-width: 0;
  }
  .plan-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    padding: 18px;
    border: 1px solid var(--admin-border);
    border-radius: 12px;
    background: var(--admin-card-bg);
    box-shadow: var(--admin-card-shadow);
    overflow-wrap: anywhere;
  }
  .plan-symbol {
    display: grid;
    place-items: center;
    flex: 0 0 38px;
    height: 38px;
    color: var(--accent);
    border-radius: 9px;
    background: var(--success-soft);
  }
  .plan-symbol.dedicated {
    background: var(--info-soft);
    color: var(--info);
  }
  .plan-card-head .plan-name {
    margin-right: auto;
    min-width: 0;
  }
  .plan-scope-label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plan-card-actions {
    margin-top: auto;
  }
  .plan-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .plan-card-head :global(.admin-badge) {
    flex: 0 0 auto;
    max-width: 40%;
    white-space: normal;
  }
  .plan-description {
    color: var(--admin-muted);
    line-height: 1.5;
  }
  .plan-facts {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(132px, 0.8fr);
    gap: 12px;
  }
  .plan-quota,
  .plan-price {
    display: grid;
    align-content: center;
    gap: 6px;
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--admin-border);
    border-radius: 10px;
    background: var(--admin-surface-2);
  }
  .plan-quota > span,
  .plan-price > span,
  .plan-scope-label {
    color: var(--admin-muted);
    font-size: 12px;
  }
  .plan-quota strong {
    color: var(--accent-readable, var(--admin-text));
    font-size: clamp(20px, 2vw, 28px);
    font-variant-numeric: tabular-nums;
  }
  .plan-price strong {
    font-size: 18px;
    font-variant-numeric: tabular-nums;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .plan-resource-relationship {
    display: grid;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--admin-border);
  }
  .plan-resource-relationship :global(.scope) {
    max-width: none;
  }
  .scope-group {
    display: grid;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--admin-border);
    border-radius: 8px;
    background: color-mix(in srgb, var(--admin-surface-2) 72%, transparent);
  }
  .plan-card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--admin-border);
  }
  .plan-card-actions :global(.admin-btn) {
    min-height: 40px;
  }
  p {
    margin: 0;
  }
  small {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.5;
    display: block;
    color: var(--admin-muted);
  }
  @media (max-width: 480px) {
    .plan-card {
      padding: 14px;
    }
    .plan-facts {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
