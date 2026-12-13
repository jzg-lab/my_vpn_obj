<script lang="ts">
  import Relationships from "./Relationships.svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { onMount } from "svelte";
  import { consumeConsoleAction } from "$lib/admin/consoleNavigation";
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
  let page = $state(0);
  let loading = $state(false);
  let failed = $state(false);
  let editing = $state<ServicePlan | null>(null);
  let editorOpen = $state(false);
  onMount(() => {
    if (consumeConsoleAction("create-plan")) editorOpen = true;
  });
  let archived = $state(false);
  let planId = $state("");
  function readTarget() {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("plan_id") || "";
    const archivedTarget = !!next && params.get("plan_archive") === "1";
    if (next === planId && (!next || archivedTarget === archived)) return;
    planId = next;
    archived = archivedTarget;
    page = 0;
  }
  function clearTarget() {
    const url = new URL(window.location.href);
    url.searchParams.delete("plan_id");
    url.searchParams.delete("plan_archive");
    window.history.pushState(null, "", url);
    planId = "";
    page = 0;
  }
  onMount(() => {
    readTarget();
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
  let request = 0;
  async function load(currentPage: number) {
    const id = ++request;
    loading = true;
    failed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/service-plans">(
            `/admin/service-plans?limit=25&offset=${currentPage * 25}&archived=${archived}${planId ? "&plan_id=" + encodeURIComponent(planId) : ""}`
          )
        )
      );
      if (id === request) {
        plans = result.plans;
        total = result.total;
        if (currentPage && currentPage * 25 >= total) page = Math.max(0, Math.ceil(total / 25) - 1);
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

<section class="service-plans" aria-busy={loading}>
  <AdminListToolbar {total} totalLabel={at("services_plans_count")}>
    {#snippet actions()}
      {#if planId}<AdminButton onclick={clearTarget}>{at("links_clear")}</AdminButton>{/if}
      <AdminButton
        onclick={() => {
          if (planId) clearTarget();
          archived = !archived;
          page = 0;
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
  {#if failed}<p role="alert">{at("services_request_failed")}</p>
  {:else if loading}<p role="status">{at("loading")}</p>
  {:else if !plans.length}<AdminEmptyState tone="card">{at("services_no_plans")}</AdminEmptyState>
  {:else}
    <AdminTable>
      <thead
        ><tr
          >{#each ["services_name", "services_resource_type", "services_traffic_rule", "services_quota", "services_validity_days", "services_price", "status", "actions"] as key}<th
              >{at(key)}</th
            >{/each}</tr
        ></thead
      >
      <tbody
        >{#each plans as plan (plan.id)}<tr>
            <td data-label={at("services_name")}
              ><strong>{plan.terms.name}</strong><small
                >{at("services_revision", { revision: plan.revision })}</small
              ></td
            >
            <td data-label={at("services_resource_type")}
              >{at(`services_${plan.terms.resource_type}`)}</td
            >
            <td data-label={at("services_traffic_rule")}
              >{at(`services_${plan.terms.traffic_rule}`)}</td
            >
            <td data-label={at("services_quota")}>{serviceBytes(plan.terms.quota_bytes)}</td>
            <td data-label={at("services_validity_days")}>{plan.terms.validity_days}</td>
            <td data-label={at("services_price")}>{plan.terms.price} {plan.terms.currency}</td>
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
  {#if total > 25}<AdminPagination
      {page}
      pageCount={Math.ceil(total / 25)}
      {total}
      disabled={loading}
      onPageChange={(value) => {
        page = value;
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
        archived = false;
        page = 0;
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
  .plan-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .service-plans {
    display: grid;
    gap: 16px;
  }
  p {
    margin: 0;
  }
  small {
    display: block;
    color: var(--admin-muted);
  }
</style>
