<script lang="ts">
  import Relationships from "./Relationships.svelte";
  import { onDestroy, untrack } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminDashboardGrid,
    AdminEmptyState,
  } from "$components/patterns/admin/index.js";
  import { unwrap, builtApiPath, type ApiClient } from "$lib/webapp/publicApi";
  import type { components } from "$lib/api/openapi.generated";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceDate } from "$lib/webapp/independentServices";
  import {
    consoleAccessDenied,
    readServicesRoute,
    servicesRouteUrl,
    type ConsoleSummary,
  } from "$lib/admin/consoleServices";
  import { readConsoleNodes } from "$lib/admin/readConsoleNodes";
  import ServiceTodo from "./operations/ServiceTodo.svelte";
  import {
    nodesRouteUrl,
    nodeRelatedUrl,
    readNodesRoute,
    type NodesRoute,
  } from "$lib/admin/consoleNodesNavigation";
  import ConsoleNodeSources from "./nodes/ConsoleNodeSources.svelte";
  import { withRoutePrefix } from "$lib/webapp/routes";
  import { operationsRouteUrl, readOperationsRoute } from "$lib/admin/consoleGlobalOperations";
  import ConsoleNodeInventory from "./nodes/ConsoleNodeInventory.svelte";
  import ConsoleOverviewSignals from "./overview/ConsoleOverviewSignals.svelte";
  import ConsoleOverviewFeedback from "./overview/ConsoleOverviewFeedback.svelte";
  import ConsoleOverviewCharts from "./overview/ConsoleOverviewCharts.svelte";
  import { buildAdminSupportTicketsPath } from "$lib/webapp/publicApi";
  import type { ConsoleNodeTrafficPreset } from "$lib/admin/consoleNodesTypes";

  let {
    api,
    at,
    routePrefix = "",
  }: { api: ApiClient["api"]; at: ServiceTranslate; routePrefix?: string } = $props();
  let summary = $state<ConsoleSummary | null>(null);
  let nodes = $state<components["schemas"]["ConsoleNodesListOut"] | null>(null);
  let localFailed = $state(false);
  let nodesFailed = $state(false);
  let loading = $state(true);
  let nodesLoading = $state(true);
  let summaryOpen = $state(false);
  let summaryLoading = $state(false);
  let feedbackLoading = $state(true);
  let ticketsLoading = $state(true);
  let controller: AbortController | null = null;
  let request = 0;
  let supportStats = $state<components["schemas"]["AdminSupportStatsOut"] | null>(null);
  let feedbackFailed = $state(false);
  let feedbackReadAt = $state<string | null>(null);
  let tickets = $state<components["schemas"]["AdminSupportTicketOut"][] | null>(null);
  let ticketsFailed = $state(false);
  let trafficWindow = $state<ConsoleNodeTrafficPreset>("7d");
  let todos = $state<components["schemas"]["ConsoleGlobalOperationsOut"] | null>(null);
  const healthFields = [
    "delivery_pending",
    "delivery_failed",
    "sync_pending",
    "sync_failed",
    "usage_failed",
    "usage_unobserved",
    "cycle_pending",
    "account_sync_pending",
    "account_sync_failed",
  ] as const;
  const exitFields = [
    "available",
    "occupied",
    "pending_verification",
    "pending_reclaim",
    "disabled",
    "unverified_total",
  ] as const;

  let pickingCustomer = $state(false);
  function openSection(section: string, status = "", action = "") {
    let url: URL;
    if (section === "console-operations")
      url = operationsRouteUrl(
        window.location.href,
        { ...readOperationsRoute(""), needsAttention: true, queue: "current" },
        routePrefix
      );
    else if (section === "services")
      url = servicesRouteUrl(
        window.location.href,
        { ...readServicesRoute(""), status: status || "all" },
        routePrefix
      );
    else {
      url = new URL(window.location.href);
      url.pathname = withRoutePrefix(`/admin/${section}`, routePrefix);
      for (const key of ["service_id", "node_id", "q", "status", "sort", "page", "user_id"])
        url.searchParams.delete(key);
      url.searchParams.set("section", section);
      if (action) url.searchParams.set("action", action);
      if (section === "nodes") url.searchParams.delete("nodes_view");
    }
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function openNodes(status: NodesRoute["status"] = "all") {
    const url = nodesRouteUrl(
      window.location.href,
      { ...readNodesRoute(""), status, trafficWindow },
      routePrefix
    );
    url.searchParams.delete("nodes_view");
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function openTodo(serviceId: string) {
    const url = operationsRouteUrl(
      window.location.href,
      {
        ...readOperationsRoute(""),
        needsAttention: true,
        queue: "current",
        serviceId,
        detailServiceId: serviceId,
      },
      routePrefix
    );
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function openNode(id: string) {
    const url = new URL(window.location.href);
    url.pathname = withRoutePrefix("/admin/nodes", routePrefix);
    url.searchParams.set("section", "nodes");
    url.searchParams.set("node_id", id);
    url.searchParams.delete("nodes_view");
    url.searchParams.set("nodes_traffic_window", trafficWindow);
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  async function read<T>(
    token: number,
    promise: Promise<T>,
    apply: (value: T) => void,
    fail: () => void
  ) {
    try {
      const value = await promise;
      if (token === request) apply(value);
    } catch (error) {
      if (token !== request) return;
      if (consoleAccessDenied(error)) {
        request++;
        controller?.abort();
        todos = null;
        summary = null;
        nodes = null;
        supportStats = null;
        tickets = null;
        feedbackReadAt = null;
        localFailed = nodesFailed = feedbackFailed = ticketsFailed = true;
        loading = nodesLoading = summaryLoading = feedbackLoading = ticketsLoading = false;
        return;
      }
      fail();
    }
  }

  async function loadSummary() {
    if (!controller || controller.signal.aborted || summaryLoading) return;
    const token = request;
    summaryLoading = true;
    localFailed = false;
    await read(
      token,
      api("/admin/console/summary", { signal: controller.signal }).then(unwrap),
      (value) => {
        summary = value;
      },
      () => {
        localFailed = true;
      }
    );
    if (token === request) summaryLoading = false;
  }

  async function load(window: ConsoleNodeTrafficPreset = trafficWindow) {
    const token = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    const signal = controller.signal;
    feedbackLoading = true;
    ticketsLoading = true;
    nodesLoading = true;
    summaryLoading = false;
    if (summaryOpen) void loadSummary();
    else {
      summary = null;
      localFailed = false;
    }
    await Promise.all([
      read(
        token,
        readConsoleNodes(
          api,
          builtApiPath<"/api/admin/console/nodes">(
            `/admin/console/nodes?page_size=5&page=0&traffic_window=${window}`
          ),
          signal,
          !nodes
            ? (page) => {
                if (token === request) nodes = page;
              }
            : undefined
        ),
        (value) => {
          nodes = value;
          trafficWindow = window;
          nodesFailed = false;
        },
        () => {
          nodesFailed = true;
        }
      ).finally(() => {
        if (token === request) nodesLoading = false;
      }),
      read(
        token,
        api("/admin/support/stats", { signal }).then(unwrap),
        (value) => {
          supportStats = value.stats;
          feedbackReadAt = new Date().toISOString();
          feedbackFailed = false;
        },
        () => {
          feedbackFailed = true;
          supportStats = null;
          feedbackReadAt = null;
        }
      ).finally(() => {
        if (token === request) feedbackLoading = false;
      }),
      read(
        token,
        api(
          buildAdminSupportTicketsPath(
            new URLSearchParams({
              limit: "3",
              offset: "0",
              status: "awaiting_admin",
              sort: "importance_desc",
            })
          ),
          { signal }
        ).then(unwrap),
        (value) => {
          tickets = value.tickets;
          ticketsFailed = false;
        },
        () => {
          ticketsFailed = true;
        }
      ).finally(() => {
        if (token === request) ticketsLoading = false;
      }),
      read(
        token,
        api(
          builtApiPath<"/api/admin/console/operations">(
            "/admin/console/operations?needs_attention=true&limit=4&queue=current"
          ),
          { signal }
        ).then(unwrap),
        (value) => {
          todos = value;
        },
        () => {
          todos = null;
        }
      ),
    ]);
    if (token === request) loading = false;
  }

  $effect(() => {
    untrack(() => {
      void load("7d");
    });
  });
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<section class="console-overview" aria-label={at("console_overview")} aria-busy={loading}>
  <header class="overview-intro">
    <div>
      <h2>{at("console_ops_intro_title")}</h2>
      <p class="admin-muted">{at("console_ops_subtitle")}</p>
    </div>
    <AdminButton disabled={loading} onclick={() => load()}>{at("refresh")}</AdminButton>
  </header>
  <div class="overview-actions">
    <Relationships {api} {at} {routePrefix} />
    <AdminButton variant="primary" onclick={() => openSection("service-plans", "", "create-plan")}
      >{at("services_new_plan")}</AdminButton
    >
    <AdminButton onclick={() => (pickingCustomer = true)}
      >{at("console_activate_customer")}</AdminButton
    >
    <AdminButton onclick={() => openSection("nodes", "", "add-node")}
      >{at("console_node_assets_start")}</AdminButton
    >
  </div>
  {#if pickingCustomer}
    {#await import("./overview/OverviewActivation.svelte") then { default: Activation }}
      <Activation
        {api}
        {at}
        onclose={() => (pickingCustomer = false)}
        oncreated={(userId) => {
          pickingCustomer = false;
          window.history.pushState(
            null,
            "",
            nodeRelatedUrl(window.location.href, { userId }, routePrefix)
          );
          window.dispatchEvent(new PopStateEvent("popstate"));
        }}
      />
    {:catch}<p role="alert">
        {at("services_request_failed")}
        <AdminButton onclick={() => (pickingCustomer = false)}>{at("close")}</AdminButton>
      </p>{/await}
  {/if}
  {#if loading && !nodes && !todos && !supportStats}<p role="status">{at("loading")}</p>{/if}
  <section class="metric-section" data-overview-todos aria-label={at("console_visual_todos")}>
    <div class="todo-heading">
      <h3>{at("console_visual_todos")} · {todos?.total ?? at("console_unknown")}</h3>
      <AdminButton size="sm" onclick={() => openSection("console-operations")}
        >{at("console_global_attention_entry")}</AdminButton
      >
    </div>
    {#if !todos && !loading}<p role="status">{at("console_todos_unavailable")}</p>{/if}
    {#if todos?.total === 0}<p class="admin-muted">{at("console_todos_empty")}</p>{/if}
    {#each todos?.operations ?? [] as operation (operation.record_type + ":" + operation.id)}
      <ServiceTodo {operation} {at} onopen={() => openTodo(operation.service_id)} />
    {/each}
  </section>
  <ConsoleOverviewSignals
    {nodes}
    stale={nodesFailed}
    stats={supportStats}
    {at}
    onNodes={openNodes}
    onFeedback={() => openSection("support")}
  />
  <details class="overview-provenance">
    <summary>{at("console_ops_chart_evidence")}</summary>
    <p class="admin-muted">{at("console_local_scope")}</p>
  </details>
  <div class="operations-priority">
    <section class="metric-section" data-console-metric="nodes">
      <h3>{at("console_nodes")}</h3>
      {#if nodesFailed}<p role="alert">
          {at(nodes ? "console_refresh_failed" : "console_nodes_failed")}
        </p>{/if}
      {#if nodes}
        <details>
          <summary>{at("console_ops_chart_evidence")}</summary>
          <p>
            {at("console_inventory_total")}: {nodes.total === null
              ? at("console_unknown")
              : nodes.total}
          </p>
          <AdminBadge variant={!nodesFailed && nodes.coverage === "complete" ? "muted" : "warning"}
            >{at(`console_nodes_coverage_${nodesFailed ? "stale" : nodes.coverage}`)}</AdminBadge
          >
          <details class="node-provenance">
            <summary>{at("console_node_metrics_source")}</summary>
            <p class="admin-muted">{at("console_node_scope")}</p>
            <p>{at("console_node_visuals_rate_scope")}</p>
            <ConsoleNodeSources
              showCoverage={false}
              coverage={nodesFailed ? "stale" : nodes.coverage}
              sources={nodes.sources}
              stale={nodesFailed}
              {at}
            />
          </details>
          <p class="admin-muted">{at("console_node_sample", { count: nodes.nodes.length })}</p>
        </details>
        {#if nodes.nodes.length}<ConsoleNodeInventory
            pending={nodesLoading && !nodes.traffic}
            compact
            nodes={nodes.nodes}
            traffic={nodes.traffic}
            source={nodes.sources.find((source) => source.source === "nodes")}
            stale={nodesFailed}
            {at}
            onOpenNode={openNode}
          />
        {:else if !nodesFailed && nodes.coverage === "complete"}<AdminEmptyState
            >{at("console_nodes_empty")}</AdminEmptyState
          >{/if}
      {/if}
      <AdminButton onclick={() => openSection("nodes")}>{at("console_open_nodes")}</AdminButton>
    </section>
    <section class="metric-section" data-console-metric="feedback">
      <ConsoleOverviewFeedback
        stats={supportStats}
        {tickets}
        failed={feedbackFailed}
        listFailed={ticketsFailed}
        readAt={feedbackReadAt}
        loading={feedbackLoading || ticketsLoading}
        {at}
        {routePrefix}
        onOpen={() => openSection("support")}
      />
    </section>
  </div>
  <ConsoleOverviewCharts
    {nodes}
    {tickets}
    stale={nodesFailed}
    listFailed={ticketsFailed}
    nodesPending={nodesLoading && !nodes?.traffic}
    loading={ticketsLoading}
    {at}
    onNode={openNode}
  />
  <details
    class="overview-details"
    ontoggle={(event) => {
      summaryOpen = event.currentTarget.open;
      if (summaryOpen && (!summary || localFailed)) void loadSummary();
    }}
  >
    <summary>{at("console_visual_details")}</summary>
    {#if summaryLoading}<p role="status">{at("loading")}</p>{/if}
    {#if localFailed}<p role="alert">
        {at(summary ? "console_refresh_failed" : "console_local_failed")}
      </p>{/if}
    {#if summary}
      <p data-summary-observed-at>
        {at("console_observed_at")}: {serviceDate(summary.observed_at)}
        <AdminBadge variant={localFailed ? "warning" : "muted"}
          >{at(localFailed ? "console_stale" : "console_local_records")}</AdminBadge
        >
      </p>
      <AdminDashboardGrid columns={3}>
        <section class="metric-section" data-console-metric="customers">
          <h3>{at("console_customers")}</h3>
          <p class="admin-muted">{at("console_customer_source")}</p>
          <AdminButton onclick={() => openSection("users")}>{summary.customers.total}</AdminButton>
          <p>{at("console_with_services")}: {summary.customers.with_services}</p>
          <p>{at("console_banned")}: {summary.customers.banned}</p>
        </section>
        <section class="metric-section" data-console-metric="services">
          <h3>{at("console_services")}</h3>
          <p class="admin-muted">{at("console_service_source")}</p>
          <AdminButton onclick={() => openSection("services")}>{summary.services.total}</AdminButton
          >
          <p>{at("console_entitlement_valid")}: {summary.services.entitlement_valid}</p>
          <p>{at("console_delivery_ready")}: {summary.services.delivery_ready}</p>
          <div class="metric-links">
            {#each Object.entries(summary.services.by_status) as [status, count]}<AdminButton
                size="sm"
                onclick={() => openSection("services", status)}
                >{at(`services_status_${status}`)}: {count}</AdminButton
              >{/each}
          </div>
          <p>{at("console_archived")}: {summary.services.archived}</p>
        </section>
        <section class="metric-section" data-console-metric="usage">
          <h3>{at("console_usage_aggregate")}</h3>
          <p class="admin-muted">{at("console_usage_aggregate_scope")}</p>
          <strong
            >{summary.usage.confirmed_used_bytes === null
              ? at("console_unknown")
              : serviceBytes(summary.usage.confirmed_used_bytes)}</strong
          >
          <p>
            <AdminBadge variant={summary.usage.availability === "available" ? "muted" : "warning"}
              >{at(`console_availability_${summary.usage.availability}`)}</AdminBadge
            >
          </p>
          <p>
            {at("console_samples", {
              sampled: summary.usage.services_sampled,
              total: summary.usage.services_total,
            })}
          </p>
          <p>
            {at("console_sample_oldest")}: {summary.usage.oldest_sample_at
              ? serviceDate(summary.usage.oldest_sample_at)
              : at("console_unknown")}
          </p>
          <p>
            {at("console_sample_latest")}: {summary.usage.latest_sample_at
              ? serviceDate(summary.usage.latest_sample_at)
              : at("console_unknown")}
          </p>
          <p>{at("console_usage_errors")}: {summary.usage.services_with_errors}</p>
          <AdminButton size="sm" onclick={() => openSection("services", "usage_unconfirmed")}
            >{at("console_filter_usage_unconfirmed")}</AdminButton
          >
        </section>
      </AdminDashboardGrid>
      <AdminDashboardGrid columns={3}>
        <section class="metric-section" data-console-metric="health">
          <h3>{at("console_health")}</h3>
          <p class="admin-muted">{at("console_health_source")}</p>
          <p class="admin-muted">{at("console_health_links_scope")}</p>
          <dl>
            {#each healthFields as field}<div>
                <dt>{at(`console_health_${field}`)}</dt>
                <dd>{summary.health[field]}</dd>
              </div>{/each}
          </dl>
          <p>
            {at("console_latest_any_success")}: {summary.health.latest_success_at
              ? serviceDate(summary.health.latest_success_at)
              : at("console_unknown")}
          </p>
          <p>
            {at("console_latest_attempt")}: {summary.health.latest_attempt_at
              ? serviceDate(summary.health.latest_attempt_at)
              : at("console_unknown")}
          </p>
          <p>
            {at("console_oldest_pending")}: {summary.health.oldest_pending_since
              ? serviceDate(summary.health.oldest_pending_since)
              : at("console_pending_time_unknown")}
          </p>
          <div class="metric-links">
            <AdminButton size="sm" onclick={() => openSection("console-operations")}
              >{at("console_global_attention_entry")}</AdminButton
            >
            <AdminButton size="sm" onclick={() => openSection("services", "sync_error")}
              >{at("console_filter_sync_error")}</AdminButton
            ><AdminButton size="sm" onclick={() => openSection("services", "sync_pending")}
              >{at("console_filter_sync_pending")}</AdminButton
            >
            <AdminButton size="sm" onclick={() => openSection("service-history")}
              >{at("services_history_title")}</AdminButton
            >
          </div>
        </section>
        <section class="metric-section" data-console-metric="exits">
          <h3>{at("services_exits_title")}</h3>
          <p class="admin-muted">{at("console_exit_source")}</p>
          <AdminButton onclick={() => openSection("dedicated-exits")}
            >{summary.exits.total}</AdminButton
          >
          <dl>
            {#each exitFields as field}<div>
                <dt>{at(`console_exit_${field}`)}</dt>
                <dd>{summary.exits[field]}</dd>
              </div>{/each}
          </dl>
        </section>
      </AdminDashboardGrid>
    {/if}
  </details>
</section>

<style>
  .overview-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .todo-heading {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .overview-details > summary {
    cursor: pointer;
    padding: 12px 0;
    color: var(--admin-muted);
  }
  .overview-intro h2 {
    margin: 0;
    font-size: 24px;
  }
  .console-overview {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  .overview-intro {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    text-align: left;
  }
  .overview-intro h2 {
    font-size: 20px;
    margin: 0;
  }
  .operations-priority {
    display: grid;
    gap: 16px;
    min-width: 0;
    align-items: start;
  }
  .overview-provenance,
  .node-provenance {
    margin-block: 8px;
    font-size: 12px;
    color: var(--admin-muted);
  }
  .node-provenance summary {
    cursor: pointer;
    padding-block: 6px;
  }
  @media (min-width: 1200px) {
    .operations-priority {
      grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr);
    }
  }
  p {
    margin: 8px 0;
    overflow-wrap: anywhere;
  }
  .metric-section {
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--admin-border);
    border-radius: 14px;
    background: var(--admin-surface);
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  dl {
    margin: 12px 0;
  }
  dl > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 6px 0;
  }
  dt {
    color: var(--admin-muted);
  }
  dd {
    margin: 0;
  }
  .metric-links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
</style>
