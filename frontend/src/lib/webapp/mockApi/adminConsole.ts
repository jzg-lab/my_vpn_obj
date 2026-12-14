import type { components } from "$lib/api/openapi.generated";
import type { DedicatedExit, ServicePlan, UserService } from "$lib/admin/servicePlans";
import { consoleNodeDetailFixture, consoleNodeFixture } from "$lib/admin/consoleNodesFixtures";
import { visualNodeResponse } from "./visualNodes";
import { demoAccounts } from "./visualServices";
import { demoAdminUserById } from "./users";

type Schema = components["schemas"];
type State = {
  services: UserService[];
  archived: UserService[];
  plans: ServicePlan[];
  exits: DedicatedExit[];
  owner: number;
};
function serviceCustomer(userId: number | null): Schema["ConsoleCustomerOut"] {
  const user = userId === null ? undefined : demoAdminUserById(userId);
  return {
    user_id: userId,
    minishop_id: user?.minishop_id ?? (userId === null ? null : `MS-${userId}`),
    username: user?.username ?? null,
    email: user?.email ?? null,
    first_name: user?.first_name ?? null,
    last_name: user?.last_name ?? null,
    is_banned: user ? Boolean(user.is_banned) : null,
  };
}

export function withCustomerServiceSummaries(
  response: unknown,
  services: readonly UserService[]
): unknown {
  if (
    !response ||
    typeof response !== "object" ||
    !("ok" in response) ||
    response.ok !== true ||
    !("users" in response) ||
    !Array.isArray(response.users)
  )
    return response;
  const users: unknown[] = response.users;
  const userIdOf = (user: unknown): number | undefined => {
    if (!user || typeof user !== "object" || !("user_id" in user)) return undefined;
    const id = user.user_id;
    if (typeof id !== "number" && (typeof id !== "string" || !id.trim())) return undefined;
    return Number.isSafeInteger(Number(id)) ? Number(id) : undefined;
  };
  const now = new Date().toISOString();
  const summaries = new Map<number, Schema["ConsoleCustomerServicesOut"]>();
  const banned = new Set<number>();
  for (const user of users) {
    const userId = userIdOf(user);
    if (userId === undefined) continue;
    if (user && typeof user === "object" && "is_banned" in user && user.is_banned === true)
      banned.add(userId);
    summaries.set(userId, {
      weekly_bytes: 0,
      remaining_bytes: null,
      remaining_plan: null,
      nearest_expiry: null,
      usage_preview: [],
      total: 0,
      by_status: {
        active: 0,
        pending: 0,
        paused: 0,
        cancelled: 0,
        expired: 0,
        exhausted: 0,
        account_banned: 0,
      },
      sync_error: 0,
      sync_pending: 0,
      cycle_pending: 0,
      sync_unobserved: 0,
      usage_unobserved: 0,
      oldest_sync_confirmed_at: null,
      latest_sync_confirmed_at: null,
      oldest_usage_sync_at: null,
      latest_usage_sync_at: null,
      observed_at: now,
      source: "local_independent_service_records",
      scope: "current_owner_excludes_archived",
      activity: "not_collected",
    });
  }
  for (const service of services) {
    if (service.user_id === null) continue;
    const summary = summaries.get(service.user_id);
    if (!summary) continue;
    summary.total++;
    // The default demo has no Panel day samples.
    summary.weekly_bytes = demoAccounts.get(service.user_id) ?? null;
    const status = banned.has(service.user_id) ? "account_banned" : service.status;
    if (
      (status === "active" || status === "exhausted") &&
      (!summary.nearest_expiry ||
        Date.parse(service.expires_at) < Date.parse(summary.nearest_expiry))
    )
      summary.nearest_expiry = service.expires_at;
    if (
      (status === "active" || status === "exhausted") &&
      service.last_usage_sync_at &&
      !service.usage_error &&
      !service.cycle_pending
    ) {
      const { id, name, traffic_rule, used_bytes, quota_bytes, expires_at } = service;
      summary.usage_preview = [
        ...(summary.usage_preview ?? []),
        { id, name, traffic_rule, used_bytes, quota_bytes, expires_at },
      ]
        .sort(
          (a, b) =>
            a.quota_bytes - a.used_bytes - (b.quota_bytes - b.used_bytes) ||
            a.id.localeCompare(b.id)
        )
        .slice(0, 2);
      const remaining = Math.max(0, service.quota_bytes - service.used_bytes);
      if (summary.remaining_bytes === null || remaining < summary.remaining_bytes) {
        summary.remaining_bytes = remaining;
        summary.remaining_plan = service.name;
      }
    }
    summary.by_status[status] = (summary.by_status[status] ?? 0) + 1;
    if (service.connection_state === "error" || service.sync_error || service.usage_error)
      summary.sync_error++;
    if (service.sync_pending) summary.sync_pending++;
    if (service.cycle_pending) summary.cycle_pending++;
    if (!service.sync_confirmed_at) summary.sync_unobserved++;
    if (!service.last_usage_sync_at) summary.usage_unobserved++;
    for (const [value, oldest, latest] of [
      [service.sync_confirmed_at, "oldest_sync_confirmed_at", "latest_sync_confirmed_at"],
      [service.last_usage_sync_at, "oldest_usage_sync_at", "latest_usage_sync_at"],
    ] as const) {
      if (!value) continue;
      if (!summary[oldest] || Date.parse(value) < Date.parse(summary[oldest]))
        summary[oldest] = value;
      if (!summary[latest] || Date.parse(value) > Date.parse(summary[latest]))
        summary[latest] = value;
    }
  }
  return {
    ...response,
    users: users.map((user) => {
      const userId = userIdOf(user);
      const summary = userId === undefined ? undefined : summaries.get(userId);
      return summary && user && typeof user === "object"
        ? { ...user, independent_services: summary }
        : user;
    }),
  };
}

export function adminConsoleDemoResponse(url: URL, state: State): unknown {
  const route = url.pathname;
  if (
    !/^\/admin\/console\/(?:summary|nodes(?:\/[^/]+)?|services(?:\/[^/]+(?:\/(?:resources|traffic))?)?)$/.test(
      route
    )
  )
    return undefined;
  const now = new Date().toISOString();
  const { services, archived, plans, exits } = state;
  const page = Math.max(0, Number(url.searchParams.get("page")) || 0);
  const pageSize = Math.max(1, Math.min(100, Number(url.searchParams.get("page_size")) || 25));
  const sources: Schema["ConsoleNodeSourceOut"][] = (
    ["nodes", "hosts", "internal_squads"] as const
  ).map((source) => ({
    source,
    availability: "unconfigured",
    attempted_at: now,
    last_success_at: null,
    error: "not_configured",
  }));
  const sampled = services.filter((service) => service.last_usage_sync_at);
  const times = sampled.map((service) => service.last_usage_sync_at!).sort();
  const count = (predicate: (service: UserService) => boolean) => services.filter(predicate).length;
  if (route === "/admin/console/summary") {
    const health = [...services, ...archived];
    const summary: Schema["ConsoleSummaryOut"] = {
      observed_at: now,
      timezone: "Asia/Shanghai",
      refresh_mode: "read_only_local_records",
      customers: {
        total: demoAccounts.size || 1,
        with_services: new Set(services.map((s) => s.user_id)).size,
        banned: 0,
        source: "business_accounts",
      },
      services: {
        source: "nonarchived_services",
        total: services.length,
        archived: archived.length,
        by_status: Object.fromEntries(
          [...new Set(services.map((s) => s.status))].map((status) => [
            status,
            count((s) => s.status === status),
          ])
        ),
        entitlement_valid: count((s) => s.status === "active"),
        delivery_ready: count(
          (s) =>
            s.status === "active" &&
            s.connection_state === "ready" &&
            !s.sync_pending &&
            !s.sync_error &&
            !s.usage_error &&
            s.usage_total_bytes !== null &&
            !!s.last_usage_sync_at
        ),
      },
      usage: {
        source: "persisted_service_usage",
        scope: "current_period_upload_plus_download_business_payload",
        unit: "bytes",
        freshness: "last_confirmed_observation",
        confirmed_used_bytes: sampled.length
          ? sampled.reduce((sum, s) => sum + s.used_bytes, 0)
          : services.length
            ? null
            : 0,
        services_total: services.length,
        services_sampled: sampled.length,
        services_with_errors: count((s) => !!s.usage_error),
        oldest_sample_at: times[0] || null,
        latest_sample_at: times.at(-1) || null,
        availability:
          services.length && !sampled.length
            ? "unknown"
            : sampled.length === services.length && !count((s) => !!s.usage_error)
              ? "available"
              : "partial",
      },
      health: {
        source: "local_service_and_account_sync_records",
        scope: "including_archived_services",
        pending_time_unavailable_reason: "enqueue_time_not_recorded",
        delivery_pending: health.filter((s) => s.connection_state === "pending").length,
        delivery_failed: health.filter((s) => s.connection_state === "error").length,
        sync_pending: health.filter((s) => s.sync_pending).length,
        sync_failed: health.filter((s) => s.sync_error).length,
        usage_failed: health.filter((s) => s.usage_error).length,
        usage_unobserved: health.filter((s) => !s.last_usage_sync_at).length,
        cycle_pending: health.filter((s) => s.cycle_pending).length,
        account_sync_pending: 0,
        account_sync_failed: 0,
        latest_success_at:
          health
            .map((s) => s.sync_confirmed_at)
            .filter((v): v is string => !!v)
            .sort()
            .at(-1) || null,
        latest_attempt_at: null,
        oldest_pending_since: null,
      },
      exits: {
        source: "dedicated_exit_inventory",
        overlap: "pending_reclaim_subset_of_occupied_disabled_may_overlap",
        total: exits.length,
        available: exits.filter((e) => e.enabled && !e.service_id && e.verified_at).length,
        occupied: exits.filter((e) => e.service_id).length,
        pending_verification: exits.filter((e) => e.enabled && !e.service_id && !e.verified_at)
          .length,
        pending_reclaim: exits.filter(
          (e) =>
            e.service_id &&
            services.some(
              (s) => s.id === e.service_id && ["expired", "cancelled"].includes(s.status)
            )
        ).length,
        disabled: exits.filter((e) => !e.enabled).length,
        unverified_total: exits.filter((e) => !e.verified_at).length,
      },
    };
    return { ok: true, ...summary };
  }
  if (
    route.startsWith("/admin/console/nodes") &&
    new URLSearchParams(window.location.search).get("relations_demo") === "1"
  ) {
    if (demoAccounts.size) {
      const response = visualNodeResponse(route, url, page, pageSize);
      if (response) return response;
    }
    const node = consoleNodeFixture;
    if (route === `/admin/console/nodes/${node.id}`) {
      return { ok: true, ...consoleNodeDetailFixture, services: [] };
    }
    if (route === "/admin/console/nodes") {
      const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
      const matches =
        ["all", "unknown"].includes(url.searchParams.get("status") || "all") &&
        [node.name, node.id, node.address].some((text) => text?.toLowerCase().includes(q));
      const result: Schema["ConsoleNodesListOut"] = {
        nodes: matches && !page ? [node] : [],
        traffic: null,
        total: matches ? 1 : 0,
        page,
        page_size: pageSize,
        coverage: "partial",
        sources: consoleNodeDetailFixture.sources,
        cache_ttl_seconds: 30,
      };
      return { ok: true, ...result };
    }
  }
  if (route === "/admin/console/nodes") {
    const result: Schema["ConsoleNodesListOut"] = {
      nodes: [],
      traffic: null,
      total: null,
      page,
      page_size: pageSize,
      coverage: "unavailable",
      sources,
      cache_ttl_seconds: 30,
    };
    return { ok: true, ...result };
  }
  if (route === `/admin/console/nodes/${consoleNodeDetailFixture.node.id}`)
    return { ok: true, ...consoleNodeDetailFixture };
  if (route.startsWith("/admin/console/nodes/")) return { ok: false, error: "node_not_found" };
  if (route === "/admin/console/services") {
    const q = (url.searchParams.get("q") || "").toLowerCase();
    const status = url.searchParams.get("status") || "all";
    const userId = url.searchParams.get("user_id");
    const rows = services.filter((s) => {
      if (userId && String(s.user_id) !== userId) return false;
      if (
        ![s.name, s.id, serviceCustomer(s.user_id).minishop_id].some((value) =>
          value?.toLowerCase().includes(q)
        )
      )
        return false;
      if (status === "sync_error") return !!s.sync_error;
      if (status === "sync_pending") return s.sync_pending;
      if (status === "usage_unconfirmed")
        return !s.last_usage_sync_at || !!s.usage_error || s.cycle_pending;
      if (status === "expiring")
        return (
          Date.parse(s.expires_at) > Date.now() &&
          Date.parse(s.expires_at) <= Date.now() + 7 * 86400000
        );
      return status === "all" || s.status === status;
    });
    const sort = url.searchParams.get("sort") || "created_desc";
    rows.sort((a, b) =>
      sort === "usage_desc"
        ? b.used_bytes - a.used_bytes
        : sort.startsWith("expires")
          ? (Date.parse(a.expires_at) - Date.parse(b.expires_at)) * (sort.endsWith("desc") ? -1 : 1)
          : a.id.localeCompare(b.id) * (sort.endsWith("desc") ? -1 : 1)
    );
    const result: Schema["ConsoleServiceListOut"] = {
      services: rows
        .slice(page * pageSize, (page + 1) * pageSize)
        .map((service) => ({ service, customer: serviceCustomer(service.user_id) })),
      total: rows.length,
      page,
      page_size: pageSize,
      observed_at: now,
      expiring_within_days: 7,
    };
    return { ok: true, ...result };
  }
  const service = services.find((s) => s.id === route.split("/")[4]);
  if (!service) return { ok: false, error: "service_not_found" };
  if (route.endsWith("/traffic")) {
    const result: Schema["ConsoleServiceTrafficOut"] = {
      service_id: service.id,
      start_date: new Date(Date.parse(now) - 6 * 86400000).toISOString().slice(0, 10),
      end_date: now.slice(0, 10),
      timezone: "UTC",
      availability: "unconfigured",
      observed_at: null,
      days: [],
      nodes: [],
      source: "panel_service_identity_raw_traffic_not_billing",
      history_completeness: "unknown",
    };
    return { ok: true, ...result };
  }
  const terms = plans.find((p) => p.id === service.plan_id)?.terms;
  if (!terms) return { ok: false, error: "service_not_found" };
  if (route.endsWith("/resources")) {
    const result: Schema["ConsoleServiceResourcesOut"] = {
      service_id: service.id,
      status: service.status,
      connection_state: service.connection_state,
      currently_eligible: service.status === "active",
      configured_group_ids: terms.squad_uuids || [],
      groups: [],
      nodes: [],
      hosts: [],
      coverage: "unavailable",
      sources,
      local_observed_at: now,
      remote_authorization_verified: false,
      association_basis: "persisted_service_scope_not_live_connections",
    };
    return { ok: true, ...result };
  }
  const detail: Schema["ConsoleServiceDetailOut"] = {
    service,
    customer: serviceCustomer(service.user_id),
    terms,
    connection: null,
  };
  return { ok: true, ...detail };
}
