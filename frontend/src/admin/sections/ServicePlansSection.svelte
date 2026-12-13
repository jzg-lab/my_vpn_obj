<script lang="ts">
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
      planId = params.get("plan_id") ?? "";
      archived = params.get(planId ? "plan_archive" : "plans_archived") === "1";
      focused = params.get("focus_plan") ?? "";
      page = readPage(params);
    }
    window.addEventListener("popstate", readTarget);
    return () => window.removeEventListener("popstate", readTarget);
  });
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
            <td data-label={at("console_plan_scope")}>
              <div class="scope">
                {#if plan.terms.resource_type === "dedicated"}
                  <strong>{plan.terms.resource_pool || at("console_unknown")}</strong>
                  <small>{at("services_pool")}</small>
                {:else}
                  {#each plan.terms.squad_uuids as id (id)}
                    {@const group = groups.find((item) => item.id === id)}
                    {@const links = groupIndex.get(id)}
                    <div>
                      {#if !catalog && !catalogFailed}
                        {at("loading")}
                      {:else}
                        <GroupLink
                          {id}
                          name={group?.name ?? null}
                          {currentUrl}
                          {routePrefix}
                          distinguish={groups.some(
                            (other) => other.id !== id && other.name === group?.name
                          )}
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
                          {#if !links.complete && links.nodes.length}<small
                              >{at("console_rel_partial")}</small
                            >{/if}
                        {:else if !catalogFailed}<small>{at("console_group_unknown")}</small>{/if}
                      {/if}
                    </div>
                  {:else}{at("console_nodes_no_known_groups")}{/each}
                {/if}
              </div>
            </td>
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
    <p class="admin-muted">{at("services_snapshot_hint")}</p>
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
</style>
