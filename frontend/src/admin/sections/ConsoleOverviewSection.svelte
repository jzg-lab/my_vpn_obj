<script lang="ts">
  import { Activity, ArrowRight, Server } from "$components/ui/icons.js";
  import WorkbenchSummary from "./overview/WorkbenchSummary.svelte";
  import WorkbenchSearch from "./overview/WorkbenchSearch.svelte";
  import WorkbenchResources from "./overview/WorkbenchResources.svelte";
  import { readGroupPlans, type GroupPlans } from "$lib/admin/groupPlans";
  import { resourcesRouteUrl, readResourcesRoute } from "$lib/admin/consoleResources";
  import { onDestroy, tick, untrack } from "svelte";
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
  import {
    readConsoleNodes,
    readNodeAlertCount,
    nodeInventoryTotal,
    type NodeAlertStatus,
  } from "$lib/admin/readConsoleNodes";
  import WorkbenchAttention from "./overview/WorkbenchAttention.svelte";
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
  import ConsoleNodeTrafficChart from "./nodes/ConsoleNodeTrafficChart.svelte";
  import NodeViewSwitch from "./nodes/NodeViewSwitch.svelte";
  import ConsoleOverviewCharts from "./overview/ConsoleOverviewCharts.svelte";
  import { buildAdminSupportTicketsPath } from "$lib/webapp/publicApi";
  import type { ConsoleNodeTrafficPreset } from "$lib/admin/consoleNodesTypes";

  let {
    api,
    at,
    routePrefix = "",
    onNavigateSection,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    routePrefix?: string;
    onNavigateSection: (section: string) => void;
  } = $props();
  let summary = $state<ConsoleSummary | null>(null);
  let nodes = $state<components["schemas"]["ConsoleNodesListOut"] | null>(null);
  let localFailed = $state(false);
  let nodesFailed = $state(false);
  let nodeCounts = $state<Partial<Record<NodeAlertStatus, number | null>>>({});
  let loading = $state(true);
  let nodesLoading = $state(true);
  let table = $state(false);
  let feedbackPanel = $state<HTMLElement>();
  function focusPanel(panel?: HTMLElement) {
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }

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
  const inventoryStale = $derived(
    nodesFailed ||
      nodes?.coverage === "stale" ||
      nodes?.coverage === "unavailable" ||
      nodes?.sources.some(
        (source) => source.source === "nodes" && source.availability === "stale"
      ) === true
  );
  const nodeSource = $derived(nodes?.sources.find((source) => source.source === "nodes"));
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
  let detailsPanel = $state<HTMLDetailsElement>();
  let healthPanel = $state<HTMLElement>();
  let usagePanel = $state<HTMLElement>();
  function showDetails(panel?: HTMLElement) {
    if (detailsPanel) detailsPanel.open = true;
    focusPanel(panel);
  }
  const exitFields = [
    "available",
    "occupied",
    "pending_verification",
    "pending_reclaim",
    "disabled",
    "unverified_total",
  ] as const;

  let pickingCustomer = $state<{ initialQuery: string; activate: boolean } | null>(null);
  let customerPickerTrigger: HTMLElement | null = null;
  function closeCustomerPicker() {
    const trigger = customerPickerTrigger;
    pickingCustomer = null;
    void tick().then(() => {
      if (!trigger?.isConnected || !trigger.getClientRects().length || trigger.closest("[inert]"))
        return;
      trigger.focus({ preventScroll: true });
    });
  }
  let plans = $state<GroupPlans>("loading");
  let todosLoading = $state(true);
  const currentUrl = typeof window === "undefined" ? "" : window.location.href;
  function openServices(status = "all", q = "") {
    const url = servicesRouteUrl(
      window.location.href,
      {
        ...readServicesRoute(""),
        status,
        q,
        sort: status === "expiring" ? "expires_asc" : "created_desc",
      },
      routePrefix
    );
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function openSection(section: string, status = "", action = "") {
    let url: URL;
    if (section === "console-operations")
      url = operationsRouteUrl(
        window.location.href,
        { ...readOperationsRoute(""), needsAttention: true, queue: "current" },
        routePrefix
      );
    else if (section === "services") return openServices(status || "all");
    else if (section === "node-resources")
      url = resourcesRouteUrl(window.location.href, readResourcesRoute(""), routePrefix);
    else if (section === "nodes" && !action) return openNodes();
    else {
      url = new URL(window.location.href);
      url.pathname = withRoutePrefix(`/admin/${section}`, routePrefix);
      for (const key of [
        "service_id",
        "node_id",
        "q",
        "status",
        "sort",
        "page",
        "user_id",
        "plan_id",
        "plan_archive",
        "focus_plan",
        "plans_archived",
        "plans_page",
        "action",
      ])
        url.searchParams.delete(key);
      url.searchParams.set("section", section);
      if (action) url.searchParams.set("action", action);
      if (section === "nodes") url.searchParams.delete("nodes_view");
    }
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  function openNodes(status: NodesRoute["status"] = "all", query = "", nodeId = "") {
    const url = nodesRouteUrl(
      window.location.href,
      { ...readNodesRoute(""), status, trafficWindow, query, nodeId },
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
    openNodes("all", "", id);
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
        pickingCustomer = null;
        plans = "unknown";
        todosLoading = false;
        summary = null;
        nodes = null;
        nodeCounts = {};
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
    todosLoading = true;
    let requestedPlans = false;
    nodeCounts = {};
    let pagedTotal: number | null = null;
    function showNodes(page: components["schemas"]["ConsoleNodesListOut"]) {
      if (token !== request) return;
      nodes = page;
      const total = nodeInventoryTotal(page);
      if (total === null || total === page.nodes.length) {
        pagedTotal = null;
        const count = (status: NodeAlertStatus) =>
          total === null ? null : page.nodes.filter((node) => node.status === status).length;
        nodeCounts = { offline: count("offline"), unknown: count("unknown") };
      } else if (pagedTotal !== total) {
        pagedTotal = total;
        nodeCounts = {};
        for (const status of ["offline", "unknown"] as const) {
          const apply = (value: number | null) => {
            if (pagedTotal === total) nodeCounts[status] = value;
          };
          void read(token, readNodeAlertCount(api, status, signal), apply, () => apply(null));
        }
      }
      if (
        !requestedPlans &&
        page.coverage !== "stale" &&
        page.coverage !== "unavailable" &&
        page.nodes.some((node) => node.groups.length)
      ) {
        requestedPlans = true;
        plans = "loading";
        void read(
          token,
          readGroupPlans(api, signal, { propagateDenied: true }),
          (value) => (plans = value),
          () => (plans = "unknown")
        );
      }
    }
    feedbackLoading = true;
    ticketsLoading = true;
    nodesLoading = true;
    summaryLoading = false;
    void loadSummary();
    await Promise.all([
      read(
        token,
        readConsoleNodes(
          api,
          builtApiPath<"/api/admin/console/nodes">(
            `/admin/console/nodes?page_size=5&page=0&traffic_window=${window}`
          ),
          signal,
          !nodes ? showNodes : undefined
        ),
        (value) => {
          showNodes(value);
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
      ).finally(() => {
        if (token === request) todosLoading = false;
      }),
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
  <WorkbenchSearch
    {api}
    {routePrefix}
    {at}
    {loading}
    onrefresh={() => load()}
    oncustomer={(initialQuery, activate) => {
      customerPickerTrigger =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      pickingCustomer = { initialQuery, activate };
    }}
    onservice={(q) => openServices("all", q)}
    onnode={(q) => openNodes("all", q)}
  />
  <section class="metric-section" data-overview-todos aria-label={at("console_visual_todos")}>
    <div class="panel-heading">
      <h3>
        <Activity size={18} aria-hidden="true" />{at("console_visual_todos")}
      </h3>
      <AdminButton size="sm" variant="ghost" onclick={() => openSection("console-operations")}
        >{at("console_global_attention_entry")}
        <ArrowRight size={14} aria-hidden="true" /></AdminButton
      >
    </div>
    <WorkbenchAttention
      {at}
      {todos}
      {todosLoading}
      nodeCounts={inventoryStale ? { offline: null, unknown: null } : nodeCounts}
      waiting={supportStats?.awaiting_admin ?? (feedbackLoading ? undefined : null)}
      issues={summary && !localFailed
        ? healthFields.flatMap((field) => {
            const count = summary?.health[field];
            return count ? [{ field, count }] : [];
          })
        : []}
      onTasks={() => openSection("console-operations")}
      onNodes={openNodes}
      onFeedback={() => focusPanel(feedbackPanel)}
      showHealth={() => showDetails(healthPanel)}
      {onNavigateSection}
      {openTodo}
      {openServices}
    />
  </section>
  {#if pickingCustomer}
    {#await import("./overview/OverviewActivation.svelte") then { default: Activation }}
      <Activation
        {api}
        {at}
        {...pickingCustomer}
        onclose={closeCustomerPicker}
        onopen={(userId) => {
          customerPickerTrigger = null;
          pickingCustomer = null;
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
        <AdminButton onclick={closeCustomerPicker}>{at("close")}</AdminButton>
      </p>{/await}
  {/if}
  <WorkbenchSummary
    {at}
    {summary}
    {summaryLoading}
    {localFailed}
    {openSection}
    showUsage={() => showDetails(usagePanel)}
  />
  <div class="workbench">
    <div class="lane">
      <section class="metric-section operations-priority" data-console-metric="nodes">
        <div class="panel-heading">
          <h3><Server size={18} aria-hidden="true" />{at("console_node_plans")}</h3>
          <AdminButton variant="ghost" size="sm" onclick={() => openNodes()}
            >{at("console_open_nodes")} <ArrowRight size={14} aria-hidden="true" /></AdminButton
          >
        </div>
        <div class="node-tools">
          <p class="scope">
            <ConsoleOverviewSignals {at} {nodes} stale={inventoryStale} />
            {#if nodes && !inventoryStale}
              {at("console_inventory_sample", {
                shown: nodes.nodes.length,
                total: nodes.total ?? at("console_unknown"),
              })}
            {/if}
            {at("console_node_plans_scope")}
          </p>
          {#if nodes?.nodes.length}<NodeViewSwitch {at} bind:table relation />{/if}
        </div>
        {#if nodesLoading && !nodes}<p role="status">{at("loading")}</p>{/if}
        {#if nodesFailed}<p role="alert">
            {at(nodes ? "console_refresh_failed" : "console_nodes_failed")}
          </p>{/if}
        {#if nodes}
          {#if nodes.nodes.length}<ConsoleNodeInventory
              pending={nodesLoading && !nodes.traffic}
              compact
              bind:table
              {currentUrl}
              {routePrefix}
              plans={inventoryStale ? "unknown" : plans}
              nodes={nodes.nodes}
              traffic={nodes.traffic}
              source={nodeSource}
              stale={inventoryStale}
              {at}
              onOpenNode={openNode}
            />
          {:else if !nodesFailed && nodes.coverage === "complete"}<AdminEmptyState
              >{at("console_nodes_empty")}</AdminEmptyState
            >
          {:else if !nodesFailed}<p class="scope">{at("console_ops_relations_failed")}</p>
          {/if}
          <details>
            <summary>{at("console_ops_chart_evidence")}</summary>
            <p>
              {at("console_inventory_total")}: {nodes.total === null
                ? at("console_unknown")
                : nodes.total}
            </p>
            <AdminBadge
              variant={!nodesFailed && nodes.coverage === "complete" ? "muted" : "warning"}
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
        {/if}
      </section>
      <div class="traffic">
        <ConsoleNodeTrafficChart
          pending={nodesLoading && !nodes?.traffic}
          {nodes}
          stale={nodesFailed}
          {at}
          onNode={openNode}
        />
      </div>
    </div>
    <div class="lane">
      <section
        class="metric-section feedback"
        bind:this={feedbackPanel}
        tabindex="-1"
        aria-label={at("console_feedback_title")}
        data-console-metric="feedback"
      >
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
      <div class="metric-section">
        <WorkbenchResources {at} open={openSection} />
      </div>
      <div class="topics">
        <ConsoleOverviewCharts {tickets} listFailed={ticketsFailed} loading={ticketsLoading} {at} />
      </div>
    </div>
  </div>
  <details bind:this={detailsPanel} class="overview-details">
    <summary>{at("console_visual_details")}</summary>
    <p class="admin-muted">{at("console_local_scope")}</p>
    {#if summaryLoading}<p role="status">{at("loading")}</p>{/if}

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
        <section
          class="metric-section"
          data-console-metric="usage"
          bind:this={usagePanel}
          tabindex="-1"
        >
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
        <section
          class="metric-section"
          data-console-metric="health"
          bind:this={healthPanel}
          tabindex="-1"
        >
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
  .console-overview,
  .lane,
  .workbench {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    align-content: start;
    align-items: start;
    overflow-wrap: anywhere;
  }
  .console-overview {
    --overview-surface: var(--admin-surface);
    --overview-border: color-mix(in srgb, var(--admin-border-strong) 72%, transparent);
  }
  .metric-section[tabindex] {
    scroll-margin-top: 16px;
  }
  .node-tools {
    margin-block: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 18px;
    flex-wrap: wrap;
  }
  .node-tools .scope {
    margin: 0;
    flex: 1 1 270px;
  }
  @media (max-width: 1149px) {
    .lane {
      display: contents;
    }
    .traffic,
    .topics {
      order: 1;
      min-width: 0;
    }
  }
  @media (min-width: 1150px) {
    .workbench {
      grid-template-columns: minmax(0, 1.65fr) minmax(300px, 0.85fr);
    }
  }
  .panel-heading,
  h3 {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .panel-heading {
    justify-content: space-between;
  }
  .panel-heading :global(.admin-btn) {
    padding-inline: 0;
    min-height: 30px;
    height: auto;
    white-space: normal;
  }
  .scope,
  .operations-priority > details,
  .node-provenance {
    font-size: 12px;
    color: var(--admin-muted);
    line-height: 1.6;
  }
  .operations-priority > details {
    margin-top: 10px;
  }
  summary {
    cursor: pointer;
    padding-block: 5px;
  }
  .overview-details > summary {
    padding: 12px 0;
    color: var(--admin-muted);
  }
  .overview-details {
    padding: 0 16px;
    border: 1px solid var(--overview-border);
    border-radius: 10px;
    background: color-mix(in srgb, var(--overview-surface) 62%, transparent);
  }
  .overview-details[open] {
    display: grid;
    min-width: 0;
    gap: 12px;
  }
  @media (max-width: 720px) {
    .workbench,
    .console-overview,
    .lane {
      gap: 12px;
    }
    .overview-details {
      padding-inline: 12px;
    }
  }
  p {
    margin: 8px 0;
    overflow-wrap: anywhere;
  }
  .metric-section {
    min-width: 0;
    padding: clamp(14px, 1.45vw, 22px);
    border: 1px solid var(--overview-border);
    border-radius: 10px;
    background: var(--overview-surface);
    box-shadow: none;
  }
  .console-overview :global(.node-traffic-panel),
  .console-overview :global(.topics) {
    border-color: var(--overview-border);
    border-radius: 10px;
    background: var(--overview-surface);
    box-shadow: none;
  }
  h3 {
    margin: 0;
    font-size: 16px;
    line-height: 1.4;
  }
  h3 :global(svg) {
    color: var(--accent);
    flex: 0 0 auto;
  }
  dl {
    margin: 12px 0;
  }
  dl > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
    padding: 8px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--overview-border) 66%, transparent);
  }
  dl > div:last-child {
    border-bottom: 0;
  }
  dt {
    color: var(--admin-muted);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
  .metric-links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
</style>
