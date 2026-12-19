<script lang="ts">
  import { serviceDisplayStatus } from "$lib/webapp/independentServices";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import Input from "$components/ui/input.svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEmptyState,
    AdminEntityLink,
    AdminField,
    AdminListToolbar,
    AdminPagination,
    AdminSelect,
    AdminTable,
  } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { isTemporaryServiceReadFailure } from "$lib/webapp/serviceReadFailure";
  import {
    consoleSorts,
    consoleStatuses,
    customerLabel,
    readServicesRoute,
    refreshPendingDeletion,
    servicesRouteUrl,
    type ConsoleService,
    type ServicesRoute,
  } from "$lib/admin/consoleServices";
  import ConsoleServiceDetail from "./services/ConsoleServiceDetail.svelte";
  import CustomerNavigation from "./services/CustomerNavigation.svelte";
  import ServiceCards from "./services/ServiceCards.svelte";
  import { Search, RefreshCw } from "$components/ui/icons.js";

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
    readServicesRoute(typeof window === "undefined" ? "" : window.location.search)
  );
  let searchText = $state(
    readServicesRoute(typeof window === "undefined" ? "" : window.location.search).q
  );
  let rows = $state<ConsoleService[]>([]);
  let view = $state<"cards" | "table">(
    typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("services_view") === "table"
      ? "table"
      : "cards"
  );
  function changeView(next: "cards" | "table") {
    view = next;
    const url = new URL(window.location.href);
    if (next === "table") url.searchParams.set("services_view", "table");
    else url.searchParams.delete("services_view");
    window.history.replaceState(window.history.state, "", url);
  }
  let total = $state<number | undefined>();
  let observedAt = $state("");
  let loading = $state(true);
  let failed = $state(false);
  let scope = "";
  let scopeApi: ApiClient["api"] | undefined;
  let root: HTMLElement;
  let detailTrigger: HTMLElement | null = null;
  let detailScope = "";
  let triggeredServiceId = "";
  const queryScope = $derived(
    JSON.stringify([route.q, route.status, route.sort, route.page, route.userId])
  );
  let request = 0;
  let controller: AbortController | null = null;
  const statusItems = $derived(
    consoleStatuses.map((value) => ({
      value,
      label: at(value === "all" ? "console_all" : `console_filter_${value}`),
    }))
  );
  const sortItems = $derived(
    consoleSorts.map((value) => ({ value, label: at(`console_sort_${value}`) }))
  );

  function navigate(patch: Partial<ServicesRoute>) {
    route = { ...route, ...patch };
    window.history.pushState(null, "", servicesRouteUrl(window.location.href, route, routePrefix));
  }
  function openDetail(serviceId: string) {
    detailTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    detailScope = scope;
    triggeredServiceId = serviceId;
    navigate({ serviceId });
  }
  async function closeDetail() {
    const id = route.serviceId;
    navigate({ serviceId: "" });
    await tick();
    if (route.serviceId || !root?.isConnected) return;
    if (
      id === triggeredServiceId &&
      detailScope === scope &&
      detailTrigger?.isConnected &&
      !detailTrigger.matches(":disabled") &&
      root.contains(detailTrigger)
    )
      detailTrigger.focus();
    else root.querySelector<HTMLInputElement>(".admin-list-toolbar-input input")?.focus();
  }
  async function load(current: ServicesRoute) {
    const id = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    failed = false;
    const params = new URLSearchParams({
      q: current.q,
      status: current.status,
      sort: current.sort,
      page: String(current.page),
      page_size: "25",
      expiring_within_days: "7",
    });
    if (current.userId) params.set("user_id", current.userId);
    const nextScope = params.toString();
    if (scope !== nextScope || scopeApi !== api) {
      const changedScope = scope !== "";
      scope = nextScope;
      scopeApi = api;
      rows = [];
      total = undefined;
      observedAt = "";
      detailTrigger = null;
      if (changedScope && route.serviceId) void closeDetail();
    }
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/console/services">(`/admin/console/services?${params}`),
          { signal: controller.signal }
        )
      );
      if (id !== request) return;
      rows = result.services;
      total = result.total;
      observedAt = result.observed_at;
      if (current.page > 0 && current.page * result.page_size >= result.total)
        navigate({ page: Math.max(0, Math.ceil(result.total / result.page_size) - 1) });
    } catch (error) {
      if (id === request) {
        failed = true;
        if (!isTemporaryServiceReadFailure(error)) {
          rows = [];
          total = undefined;
          observedAt = "";
          detailTrigger = null;
          if (route.serviceId) void closeDetail();
        }
      }
    } finally {
      if (id === request) loading = false;
    }
  }
  $effect(() => {
    void queryScope;
    untrack(() => void load({ ...route, serviceId: "" }));
  });
  $effect(() =>
    refreshPendingDeletion(
      !loading && !failed && !route.serviceId && rows.some(({ service }) => service.delete_pending),
      () => void load(route)
    )
  );
  onMount(() => {
    const restore = () => {
      route = readServicesRoute(window.location.search);
      searchText = route.q;
      view =
        new URLSearchParams(window.location.search).get("services_view") === "table"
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

<section
  bind:this={root}
  class="console-services"
  aria-busy={loading}
  aria-label={at("console_services")}
>
  <AdminListToolbar
    {total}
    totalLabel={at("services_count")}
    columns={2}
    class="customer-toolbar"
    onsubmit={() => navigate({ q: searchText.trim(), page: 0 })}
  >
    {#snippet leading()}<CustomerNavigation
        {at}
        section="services"
        {view}
        onchange={changeView}
      />{/snippet}
    {#snippet search()}<Input
        bind:value={searchText}
        maxlength={200}
        aria-label={at("console_search")}
        placeholder={at("console_search")}
      />{/snippet}
    {#snippet searchActions()}<AdminButton type="submit" variant="ghost" aria-label={at("search")}
        ><Search size={16} /></AdminButton
      >{/snippet}
    {#snippet filters()}
      <AdminField label={at("status")}
        ><AdminSelect
          value={route.status}
          items={statusItems}
          ariaLabel={at("status")}
          onValueChange={(status) => navigate({ status, page: 0 })}
        /></AdminField
      >
      <AdminField label={at("sort")}
        ><AdminSelect
          value={route.sort}
          items={sortItems}
          ariaLabel={at("sort")}
          onValueChange={(sort) => navigate({ sort, page: 0 })}
        /></AdminField
      >
    {/snippet}
    {#snippet actions()}
      <AdminButton
        size="icon"
        disabled={loading}
        aria-label={at("refresh")}
        title={at("refresh")}
        onclick={() => load(route)}><RefreshCw size={16} /></AdminButton
      >
    {/snippet}
  </AdminListToolbar>

  {#if route.userId}<p>
      {at("console_customer_filter", { id: route.userId })}
      <AdminButton size="sm" onclick={() => navigate({ userId: "", page: 0 })}
        >{at("console_clear_customer")}</AdminButton
      >
    </p>{/if}
  {#if failed}<p role="alert">
      {at("services_load_failed")}
      {observedAt
        ? at("services_snapshot_observed_stale", { time: serviceDate(observedAt) })
        : at("services_snapshot_unknown")}
    </p>
  {:else if loading}<p role="status">{at("loading")}</p>
  {/if}
  {#if observedAt && !rows.length}<AdminEmptyState tone="card"
      >{at("console_no_services")}</AdminEmptyState
    >
  {:else if rows.length}
    {#if view === "cards"}
      <ServiceCards {at} {rows} {onOpenUserCard} {openDetail} />
    {:else}
      <AdminTable
        ><thead
          ><tr
            >{#each ["console_customer", "services_name", "status", "services_used", "services_expires", "services_exit_ip"] as key}<th
                >{at(key)}</th
              >{/each}</tr
          ></thead
        >
        <tbody
          >{#each rows as row (row.service.id)}
            <tr data-service-id={row.service.id}>
              <td data-label={at("console_customer")}
                >{#if row.customer.user_id === null}
                  {at("services_history_title")}
                {:else}<AdminEntityLink
                    label={customerLabel(row.customer)}
                    onclick={() => onOpenUserCard(row.customer.user_id)}
                  />{/if}</td
              >
              <td data-label={at("services_name")}
                ><AdminEntityLink
                  kind="code"
                  label={row.service.name}
                  onclick={() => openDetail(row.service.id)}
                /></td
              >
              <td data-label={at("status")}
                ><AdminBadge
                  variant={serviceDisplayStatus(row.service) === "active" ? "success" : "muted"}
                  >{at(`services_status_${serviceDisplayStatus(row.service)}`)}</AdminBadge
                >
                {#if row.service.delete_pending}<small>{at("services_deleting")}</small>
                {:else if row.service.sync_error}<small>{at("console_filter_sync_error")}</small
                  >{:else if row.service.sync_pending}<small>{at("services_sync_pending")}</small
                  >{/if}
                {#if row.service.usage_error}<small
                    >{at(
                      row.service.last_usage_sync_at
                        ? "services_usage_stale"
                        : "services_usage_unconfirmed"
                    )}</small
                  >{/if}
              </td>
              <td data-label={at("services_used")}
                >{row.service.last_usage_sync_at
                  ? serviceBytes(row.service.used_bytes)
                  : at("console_unknown")} / {serviceBytes(row.service.quota_bytes)}<small
                  >{at("services_last_sync")}: {row.service.last_usage_sync_at
                    ? serviceDate(row.service.last_usage_sync_at)
                    : at("services_never_synced")}</small
                ></td
              >
              <td data-label={at("services_expires")}>{serviceDate(row.service.expires_at)}</td>
              <td data-label={at("services_exit_ip")}
                >{row.service.exit_ip || "—"}{#if row.service.exit_ip}<small
                    >{at(
                      row.service.exit_verified ? "services_verified" : "services_unverified"
                    )}</small
                  >{/if}</td
              >
            </tr>
          {/each}</tbody
        >
      </AdminTable>
    {/if}
  {/if}
  {#if observedAt}<small>{at("console_observed_at")}: {serviceDate(observedAt)}</small>{/if}
  <p class="admin-muted">{at("console_services_scope")}</p>
  {#if total !== undefined}<AdminPagination
      page={route.page}
      pageCount={Math.ceil(total / 25)}
      {total}
      disabled={loading || failed}
      onPageChange={(page) => navigate({ page })}
      prevLabel={at("services_previous")}
      nextLabel={at("services_next")}
      pageLabel={at("services_page")}
      ofLabel={at("services_of")}
      totalLabel={at("services_count")}
      jumpLabel={at("services_page")}
      jumpAriaLabel={at("services_go_page")}
      goLabel={at("services_go_page")}
    />{/if}
</section>
{#if route.serviceId}{#key route.serviceId}<ConsoleServiceDetail
      {api}
      {at}
      {routePrefix}
      serviceId={route.serviceId}
      {onOpenUserCard}
      onclose={closeDetail}
      ondeletion={(deleted) => {
        if (deleted) rows = rows.filter((row) => row.service.id !== route.serviceId);
        void closeDetail();
        void load({ ...route, serviceId: "" });
      }}
    />{/key}{/if}

<style>
  .console-services {
    display: grid;
    gap: 20px;
    min-width: 0;
  }
  p {
    margin: 0;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    color: var(--admin-muted);
    overflow-wrap: anywhere;
  }
</style>
