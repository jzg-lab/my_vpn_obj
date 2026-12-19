import { consoleNodeFixture } from "$lib/admin/consoleNodesFixtures";
import { serviceExpiringSoon } from "../independentServices";
import type { DemoAdminUser } from "./dataset";
import type { components } from "$lib/api/openapi.generated.js";
import { jsonBody } from "../demoMockRuntime.js";
import type { ServicePlan, DedicatedExit, UserService } from "$lib/admin/servicePlans.js";
import { canResetUsage } from "$lib/admin/serviceChanges";
import type { ServiceOrder } from "$lib/admin/serviceHistory";
import { adminConsoleDemoResponse, withCustomerServiceSummaries } from "./adminConsole";
import { createConsoleServiceOperationsDemo } from "./consoleServiceOperations";
import { createExitReplacementDemo } from "./exitReplacement";
import { consoleGlobalOperationsDemoResponse } from "./consoleGlobalOperations";
import { demoAccounts, visualServiceData, resetVisualServices } from "./visualServices";
import { demoAdminUserById } from "./users";

const stamp = "2026-10-22T04:00:00Z";
const uuid = "11111111-1111-4111-8111-111111111111";
const plans: ServicePlan[] = [
  {
    id: "1".repeat(32),
    revision: 1,
    enabled: true,
    updated_at: stamp,
    terms: {
      name: "Demo total",
      description: "",
      resource_type: "shared",
      traffic_rule: "total",
      quota_bytes: 100 * 2 ** 30,
      validity_days: 90,
      price: "29.90",
      currency: "CNY",
      squad_uuids: [consoleNodeFixture.groups[0].id],
      resource_pool: null,
    },
  },
  {
    id: "2".repeat(32),
    revision: 1,
    enabled: true,
    updated_at: stamp,
    terms: {
      name: "Demo dedicated",
      description: "",
      resource_type: "dedicated",
      traffic_rule: "monthly",
      quota_bytes: 50 * 2 ** 30,
      validity_days: 365,
      price: "99.00",
      currency: "CNY",
      squad_uuids: [],
      resource_pool: "demo",
    },
  },
];
const archivedPlans = new Set<string>();
const quotaHistory = new Set<string>();
const exits: DedicatedExit[] = [
  {
    id: "3".repeat(32),
    label: "Demo exit",
    revision: 1,
    ip_address: "192.0.2.10",
    resource_pool: "demo",
    squad_uuid: uuid,
    service_id: null,
    hold_order_id: null,
    hold_service_id: null,
    reclaim_pending: false,
    verified_at: null,
    enabled: true,
  },
];
const services: UserService[] = [];
const lineNotes = new Map<string, components["schemas"]["LineExitNoteOut"]>();
const orders: ServiceOrder[] = [];
const exitAudit: components["schemas"]["ExitAuditOut"][] = [];
const exitRequests = new Map<string, string>();
const archived: UserService[] = Array.from({ length: 26 }, (_, index) => ({
  id: (200 + index).toString(16).padStart(32, "0"),
  user_id: null,
  plan_id: plans[0].id,
  plan_revision: 1,
  name: `Archived plan ${index + 1}`,
  description: "",
  resource_type: "shared",
  traffic_rule: "total",
  quota_bytes: 100 * 2 ** 30,
  used_bytes: 10 * 2 ** 30,
  starts_at: stamp,
  expires_at: "2027-01-20T04:00:00Z",
  cycle_started_at: null,
  cycle_ends_at: null,
  last_usage_sync_at: stamp,
  automatic_delivery: false,
  preparation_error: null,
  cycle_pending: false,
  usage_total_bytes: null,
  usage_error: index === 0 ? "panel_usage_unavailable" : null,
  status: "cancelled",
  connection_state: "revoked",
  delete_pending: false,
  revision: 1,
  desired_status: "cancelled",
  sync_pending: false,
  sync_error: null,
  sync_confirmed_at: null,
  exit_ip: null,
  exit_verified: false,
  replacement_order_id: null,
}));
for (const service of archived)
  orders.push({
    id: `f${service.id.slice(1)}`,
    user_id: null,
    service_id: service.id,
    actor_id: 42,
    kind: "activate",
    created_at: stamp,
    snapshot: {
      terms: { ...plans[0].terms, name: service.name, price: "19.90" },
      plan_id: service.plan_id,
      plan_revision: 1,
      starts_at: stamp,
      expires_at: service.expires_at,
      exit_id: null,
      fulfillment: "manual",
    },
  });
let historyFailureShown = false;
let orderFailureShown = false;
let demoOwner = 0;
let consoleOperations = createConsoleServiceOperationsDemo();
let exitReplacement = createExitReplacementDemo();
const requests = new Map<string, UserService>();
const activationReceipts = new Map<string, { fingerprint: string; order: ServiceOrder }>();
const id = () => crypto.randomUUID().replaceAll("-", "");

export function seedIndependentServicesDemo(owner: number, empty = false) {
  demoOwner = owner;
  consoleOperations = createConsoleServiceOperationsDemo();
  exitReplacement = createExitReplacementDemo();
  services.length = 0;
  resetVisualServices();
  if (empty) return;
  const trustDemo = new URLSearchParams(window.location.search).has("trust_demo");
  for (let index = 0; index < 12; index++) {
    const cancelledMonthly = trustDemo && index === 6;
    const monthly = index === 1 || cancelledMonthly;
    const expiresAtBoundary = trustDemo && index === 1;
    const delivered =
      Boolean(new URLSearchParams(window.location.search).get("delivery")) &&
      (index === 2 ||
        (index === 3 && new URLSearchParams(window.location.search).get("delivery") !== "single"));
    services.push({
      id: String(index + 10).padStart(32, "0"),
      user_id: owner,
      plan_id: index < 2 ? plans[monthly ? 1 : 0].id : (index + 3).toString(16).padStart(32, "0"),
      plan_revision: 1,
      name: monthly ? "Demo dedicated" : "Demo total",
      description: "",
      resource_type: monthly ? "dedicated" : "shared",
      traffic_rule: monthly ? "monthly" : "total",
      quota_bytes: 100 * 2 ** 30,
      used_bytes: (index === 0 ? 117 : index === 1 ? 23 : 0) * 2 ** 30,
      starts_at: stamp,
      expires_at: expiresAtBoundary ? "2026-11-22T04:00:00Z" : "2027-01-20T04:00:00Z",
      cycle_started_at: monthly ? stamp : null,
      cycle_ends_at: monthly ? "2026-11-22T04:00:00Z" : null,
      last_usage_sync_at: index < 2 || delivered ? stamp : null,
      automatic_delivery: false,
      preparation_error: null,
      cycle_pending: monthly && new URLSearchParams(window.location.search).has("cycle_pending"),
      usage_total_bytes: delivered ? 0 : null,
      usage_error: monthly ? "panel_usage_unavailable" : null,
      status: cancelledMonthly
        ? "cancelled"
        : delivered
          ? "active"
          : index === 0
            ? "exhausted"
            : "pending",
      connection_state: cancelledMonthly ? "revoked" : delivered ? "ready" : "pending",
      delete_pending: false,
      revision: 1,
      desired_status: cancelledMonthly ? "cancelled" : "active",
      sync_pending: false,
      sync_error: null,
      sync_confirmed_at: null,
      exit_ip: monthly ? "192.0.2.10" : null,
      exit_verified: false,
      replacement_order_id: null,
    });
  }
  if (new URLSearchParams(window.location.search).get("visual_demo") === "1") {
    services.splice(0, services.length, ...visualServiceData(owner, services[0]));
  }
}

export function sortDemoWeeklyCustomers(users: DemoAdminUser[], ascending = false): void {
  if (demoAccounts.size) {
    users.sort(
      (a, b) =>
        ((demoAccounts.get(Number(a.user_id)) ?? 0) - (demoAccounts.get(Number(b.user_id)) ?? 0)) *
        (ascending ? 1 : -1)
    );
    return;
  }
  // The demo Panel has no daily observations. Only customers without services have a known zero.
  const owners = new Set(services.map((service) => service.user_id));
  users.sort(
    (a, b) =>
      Number(owners.has(Number(a.user_id))) - Number(owners.has(Number(b.user_id))) ||
      Number(a.user_id ?? 0) - Number(b.user_id ?? 0)
  );
}

export function independentServicesCustomerSummaries(response: unknown): unknown {
  return withCustomerServiceSummaries(response, services);
}

export function independentServicesDemoResponse(path: string, options: RequestInit): unknown {
  const url = new URL(path, "https://example.test");
  const route = url.pathname;
  const method = options.method || "GET";
  const account = demoAdminUserById(jsonBody(options).user_id);
  const operationState = {
    owner: Number(account?.user_id ?? 0),
    banned: !account || account.is_banned === true,
    services,
    archived,
    plans: plans.filter((plan) => !archivedPlans.has(plan.id)),
    exits,
    orders,
    operations: exitReplacement.operations,
  };
  const replacementResponse = exitReplacement.respond(path, options, {
    services,
    archived,
    exits,
    audits: exitAudit,
  });
  if (replacementResponse !== undefined) return replacementResponse;
  const operationsResponse = consoleOperations(path, options, operationState);
  if (operationsResponse !== undefined) return operationsResponse;
  const globalOperationsResponse = consoleGlobalOperationsDemoResponse(
    path,
    options,
    operationState
  );
  if (globalOperationsResponse !== undefined) return globalOperationsResponse;
  if (method === "GET") {
    const consoleResponse = adminConsoleDemoResponse(url, {
      services,
      archived,
      plans,
      exits,
      owner: demoOwner,
    });
    if (consoleResponse !== undefined) return consoleResponse;
  }
  const offset = Number(url.searchParams.get("offset") || 0);
  const limit = Number(url.searchParams.get("limit") || 100);
  if (route === "/service-catalog" && method === "GET") {
    const rows = plans
      .filter((plan) => plan.enabled)
      .map((plan) => {
        const { squad_uuids: _squads, resource_pool: _pool, ...terms } = plan.terms;
        return { id: plan.id, ...terms };
      });
    return { ok: true, plans: rows.slice(offset, offset + limit), total: rows.length };
  }
  if (/^\/services\/[^/]+\/subscription$/.test(route) && method === "GET") {
    if (new URLSearchParams(window.location.search).has("delivery_fail"))
      return { ok: false, error: "service_not_deliverable" };
    const service = services.find(
      (item) => item.id === route.split("/")[2] && item.user_id === demoOwner
    );
    if (!service || service.status !== "active")
      return { ok: false, error: "service_not_deliverable" };
    return {
      ok: true,
      subscription: {
        service_id: service.id,
        subscription_url: `https://subscription.example.test/demo-only/${service.id}`,
      },
    };
  }
  if (route.startsWith("/services/") && method === "GET") {
    const service = services.find(
      (item) => item.id === route.split("/").pop() && item.user_id === demoOwner
    );
    return service ? { ok: true, service } : { ok: false, error: "service_not_found" };
  }
  if (
    route.startsWith("/admin/service-plans/") &&
    route.endsWith("/quota-impact") &&
    method === "POST"
  ) {
    const rows = services
      .filter(
        (s) =>
          s.plan_id === route.split("/")[3] &&
          s.user_id !== null &&
          s.desired_status !== "cancelled" &&
          s.connection_state !== "revoked"
      )
      .map((s) => ({
        user_id: s.user_id,
        service_id: s.id,
        confirmed_used_bytes:
          s.last_usage_sync_at && !s.usage_error && !s.cycle_pending ? s.used_bytes : null,
      }));
    return { ok: true, impact: { services: rows, signature: "d".repeat(64) } };
  }
  if (route === "/admin/service-plans" && method === "GET") {
    const rows = plans.filter(
      (plan) =>
        (!url.searchParams.get("plan_id") || plan.id === url.searchParams.get("plan_id")) &&
        archivedPlans.has(plan.id) === (url.searchParams.get("archived") === "true")
    );
    return { ok: true, plans: rows.slice(offset, offset + limit), total: rows.length };
  }
  if (
    route.startsWith("/admin/service-plans/") &&
    route.endsWith("/lifecycle") &&
    method === "POST"
  ) {
    const body = jsonBody(options) as components["schemas"]["ServicePlanLifecycleBody"];
    const plan = plans.find((p) => p.id === route.split("/")[3]);
    if (!plan) return { ok: false, error: "plan_not_found" };
    if (plan.revision !== body.expected_revision)
      return { ok: false, error: "plan_revision_changed" };
    if (body.action === "delete") {
      if (
        quotaHistory.has(plan.id) ||
        [...services, ...archived].some((s) => s.plan_id === plan.id)
      )
        return { ok: false, error: "plan_has_history" };
      plans.splice(plans.indexOf(plan), 1);
      archivedPlans.delete(plan.id);
    } else if (archivedPlans.has(plan.id) !== (body.action === "archive")) {
      if (body.action === "restore") archivedPlans.delete(plan.id);
      else archivedPlans.add(plan.id);
      plan.enabled = false;
      plan.revision++;
    }
    return { ok: true, result: { action: body.action } };
  }
  if (route === "/admin/service-plans" && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServicePlanBody"];
    const plan: ServicePlan = { ...body, id: id(), revision: 1, updated_at: stamp };
    plans.unshift(plan);
    return { ok: true, plan };
  }
  if (route.startsWith("/admin/service-plans/") && method === "PUT") {
    const body = jsonBody(options) as components["schemas"]["ServicePlanUpdateBody"];
    const plan = plans.find((item) => item.id === route.split("/").pop());
    if (!plan) return { ok: false, error: "plan_not_found" };
    if (body.expected_revision !== plan.revision)
      return { ok: false, error: "plan_revision_changed" };
    if (plan.terms.quota_bytes !== body.terms.quota_bytes && !body.quota_change_reason?.trim())
      return { ok: false, error: "quota_change_reason_required" };
    if (archivedPlans.has(plan.id)) return { ok: false, error: "plan_archived" };
    if (plan.terms.quota_bytes !== body.terms.quota_bytes) quotaHistory.add(plan.id);
    plan.terms = body.terms;
    plan.enabled = body.enabled;
    plan.revision++;
    return { ok: true, plan };
  }
  if (route === "/admin/console/line-exits" && method === "PUT") {
    const body = jsonBody(options) as components["schemas"]["LineExitNoteBody"];
    const note =
      body.ip_address || body.network !== "unknown" || body.usage !== "unknown"
        ? { ...body, updated_at: stamp }
        : null;
    if (note) lineNotes.set(body.host_id, note);
    else lineNotes.delete(body.host_id);
    return { ok: true, note };
  }
  if (route === "/admin/console/line-exits" && method === "GET") {
    return {
      ok: true,
      plans: plans.map((plan) => ({
        id: plan.id,
        name: plan.terms.name,
        archived: archivedPlans.has(plan.id),
        enabled: plan.enabled,
        dedicated: plan.terms.resource_type === "dedicated",
        group_ids:
          plan.terms.resource_type === "shared" ? ["40000000-0000-0000-0000-000000000001"] : [],
      })),
      notes: [...lineNotes.values()],
      dedicated: exits.map((exit) => ({
        service_id: exit.service_id,
        group_id: exit.squad_uuid,
        ip_address: exit.ip_address,
        verified: !!exit.verified_at,
      })),
      services: services
        .filter((s) => s.resource_type === "shared")
        .slice(0, 2)
        .map((s) => ({
          service_id: s.id,
          plan_id: s.plan_id,
          customer_id: s.user_id,
          customer_name: "Demo",
          expires_at: s.expires_at,
          name: s.name,
          group_ids: ["40000000-0000-0000-0000-000000000001"],
        })),
    };
  }
  if (route === "/admin/dedicated-exits" && method === "GET")
    return { ok: true, exits: exits.slice(offset, offset + limit), total: exits.length };
  if (route === "/admin/dedicated-exits" && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["DedicatedExitBody"];
    if (
      exits.some(
        (item) => item.ip_address === body.ip_address || item.squad_uuid === body.squad_uuid
      )
    )
      return { ok: false, error: "exit_already_exists" };
    const resource: DedicatedExit = {
      ...body,
      revision: 1,
      id: id(),
      enabled: true,
      service_id: null,
      hold_order_id: null,
      hold_service_id: null,
      reclaim_pending: false,
      verified_at: null,
    };
    exits.unshift(resource);
    return { ok: true, exit: resource };
  }
  if (/^\/admin\/dedicated-exits\/[^/]+\/audit$/.test(route) && method === "GET") {
    const rows = exitAudit.filter((item) => item.exit_id === route.split("/")[3]);
    return { ok: true, audit: rows.slice(offset, offset + limit), total: rows.length };
  }
  if (/^\/admin\/dedicated-exits\/[^/]+\/(verify|reclaim)$/.test(route) && method === "POST") {
    const resource = exits.find((item) => item.id === route.split("/")[3]);
    const body = jsonBody(options) as
      components["schemas"]["ExitVerifyBody"] | components["schemas"]["ExitReclaimBody"];
    if (!resource) return { ok: false, error: "exit_not_found" };
    if (
      resource.hold_order_id ||
      services.some((item) => item.id === resource.service_id && item.replacement_order_id)
    )
      return { ok: false, error: "exit_replacement_in_progress" };
    const key = `${resource.id}:${body.idempotency_key}`;
    const old = exitRequests.get(key);
    if (old)
      return old === JSON.stringify(body)
        ? { ok: true, exit: resource, duplicate: true }
        : { ok: false, error: "idempotency_conflict" };
    if (resource.revision !== body.expected_revision || resource.service_id !== body.service_id)
      return { ok: false, error: "exit_revision_changed" };
    if (route.endsWith("/reclaim")) {
      if (
        !resource.reclaim_pending ||
        !("connections_stopped" in body) ||
        !body.connections_stopped ||
        !body.old_config_rejected
      )
        return { ok: false, error: "exit_stop_unconfirmed" };
      resource.enabled = true;
      resource.reclaim_pending = false;
      resource.revision++;
      exitRequests.set(key, JSON.stringify(body));
      return { ok: true, exit: resource, duplicate: false };
    }
    if (!("observed_ip" in body) || body.observed_ip !== resource.ip_address)
      return { ok: false, error: "exit_evidence_mismatch" };
    resource.verified_at = body.checked_at;
    resource.revision++;
    exitRequests.set(key, JSON.stringify(body));
    const audit = {
      id: id(),
      exit_id: resource.id,
      service_id: resource.service_id,
      actor_id: 42,
      action: "verify",
      evidence: body,
      created_at: new Date().toISOString(),
    };
    exitAudit.unshift(audit);
    return { ok: true, exit: resource, audit, duplicate: false };
  }
  if (route === "/admin/services" && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServiceActivationBody"];
    const key = `${body.user_id}:${body.idempotency_key}`;
    const previous = requests.get(key);
    const fingerprint = JSON.stringify([
      body.plan_id,
      body.expected_revision,
      body.exit_id ?? null,
      body.renew_service_id ?? null,
    ]);
    if (previous) {
      const receipt = activationReceipts.get(key);
      return receipt?.fingerprint === fingerprint
        ? { ok: true, service: previous, duplicate: true, order: receipt.order }
        : { ok: false, error: "idempotency_conflict" };
    }
    const plan = plans.find((item) => item.id === body.plan_id);
    if (!plan) return { ok: false, error: "plan_not_found" };
    if (archivedPlans.has(plan.id)) return { ok: false, error: "plan_archived" };
    if (plan.revision !== body.expected_revision)
      return { ok: false, error: "plan_revision_changed" };
    const matches = services.filter(
      (service) =>
        service.plan_id === plan.id &&
        service.user_id === body.user_id &&
        !(service.desired_status === "cancelled" && service.connection_state === "revoked")
    );
    if (!plan.enabled && !matches.length) return { ok: false, error: "plan_disabled" };
    if (!body.renew_service_id && matches.length > 1)
      return { ok: false, error: "renewal_target_required" };
    const existing = body.renew_service_id
      ? matches.find((item) => item.id === body.renew_service_id)
      : matches[0];
    if (body.renew_service_id && !existing) return { ok: false, error: "service_not_found" };
    if (existing) {
      if (existing.connection_state === "revoked" || existing.desired_status === "cancelled")
        return { ok: false, error: "service_not_editable" };
      if (
        body.exit_id &&
        !exits.some((exit) => exit.id === body.exit_id && exit.service_id === existing.id)
      )
        return { ok: false, error: "exit_unavailable" };
      const renewed = independentServicesDemoResponse(`/admin/services/${existing.id}/changes`, {
        method: "POST",
        body: JSON.stringify({
          user_id: body.user_id,
          expected_revision: existing.revision,
          idempotency_key: body.idempotency_key,
          change: {
            action: "renew",
            days: plan.terms.validity_days,
            price: plan.terms.price,
            currency: plan.terms.currency,
          },
        }),
      }) as { ok: boolean; order: ServiceOrder };
      if (renewed.ok) activationReceipts.set(key, { fingerprint, order: renewed.order });
      return renewed;
    }
    const resource = exits.find((item) => item.id === body.exit_id);
    if (
      plan.terms.resource_type === "dedicated" &&
      (!resource ||
        !resource.enabled ||
        resource.service_id ||
        resource.hold_order_id ||
        resource.resource_pool !== plan.terms.resource_pool)
    )
      return { ok: false, error: "exit_unavailable" };
    const service: UserService = {
      id: id(),
      user_id: body.user_id,
      plan_id: plan.id,
      plan_revision: plan.revision,
      name: plan.terms.name,
      description: plan.terms.description,
      resource_type: plan.terms.resource_type,
      traffic_rule: plan.terms.traffic_rule,
      quota_bytes: plan.terms.quota_bytes,
      used_bytes: 0,
      starts_at: stamp,
      expires_at: new Date(Date.parse(stamp) + plan.terms.validity_days * 86400000).toISOString(),
      cycle_started_at: plan.terms.traffic_rule === "monthly" ? stamp : null,
      cycle_ends_at: plan.terms.traffic_rule === "monthly" ? "2026-11-22T04:00:00Z" : null,
      last_usage_sync_at: null,
      automatic_delivery: !new URLSearchParams(window.location.search).get("delivery"),
      preparation_error: null,
      cycle_pending: false,
      usage_total_bytes: null,
      usage_error: null,
      status: "pending",
      connection_state: "pending",
      delete_pending: false,
      revision: 1,
      desired_status: "active",
      sync_pending: false,
      sync_error: null,
      sync_confirmed_at: null,
      exit_ip: resource?.ip_address || null,
      exit_verified: false,
      replacement_order_id: null,
    };
    if (resource) {
      resource.service_id = service.id;
      resource.revision++;
    }
    // Explicit UI fixture: metering readiness is never inferred in the live API.
    if (new URLSearchParams(window.location.search).get("delivery")) {
      service.last_usage_sync_at = stamp;
      service.usage_total_bytes = 0;
    }
    if (new URLSearchParams(window.location.search).get("mock") === "usage-reconciliation") {
      service.usage_error = "panel_usage_reset";
      service.used_bytes = 500;
      service.usage_total_bytes = 500;
      service.desired_status = "paused";
      service.status = "paused";
    }
    services.unshift(service);
    requests.set(key, service);
    const order: ServiceOrder = {
      id: id(),
      user_id: body.user_id,
      service_id: service.id,
      actor_id: 42,
      kind: "activate",
      created_at: stamp,
      snapshot: {
        terms: structuredClone(plan.terms),
        plan_id: plan.id,
        plan_revision: plan.revision,
        starts_at: service.starts_at,
        expires_at: service.expires_at,
        exit_id: resource?.id || null,
        fulfillment: "manual",
      },
    };
    activationReceipts.set(key, { fingerprint, order });
    orders.unshift(order);
    return { ok: true, service, duplicate: false, order };
  }
  const scenario = new URLSearchParams(window.location.search).get("mock");
  if (/^\/admin\/services\/[^/]+\/changes$/.test(route) && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServiceChangeBody"];
    const service = services.find(
      (item) => item.id === route.split("/")[3] && item.user_id === body.user_id
    );
    if (!service) return { ok: false, error: "service_not_found" };
    const key = `${body.user_id}:${body.idempotency_key}`;
    if (requests.has(key)) return { ok: true, service, duplicate: true };
    if (service.revision !== body.expected_revision)
      return { ok: false, error: "service_revision_changed" };
    if (body.change.action === "renew" && archivedPlans.has(service.plan_id))
      return { ok: false, error: "plan_archived" };
    const changedAt = new Date().toISOString();
    const before = {
      desired_status: service.desired_status,
      expires_at: service.expires_at,
      revision: service.revision,
      used_bytes: service.used_bytes,
    };
    if (body.change.action === "reset_usage") {
      if (!canResetUsage(service) || body.change.expected_cycle_ends_at !== service.cycle_ends_at)
        return { ok: false, error: "usage_reset_unavailable" };
      service.used_bytes = 0;
      service.last_usage_sync_at = changedAt;
      if (service.status === "exhausted") service.status = "active";
    } else if (body.change.action === "reconcile_usage") {
      if (!["paused", "cancelled"].includes(service.desired_status))
        return { ok: false, error: "usage_reconciliation_pause_required" };
      if (
        body.change.expected_raw_bytes !== 100 ||
        (body.change.verified_total_bytes ?? 0) < service.used_bytes
      )
        return { ok: false, error: "usage_reconciliation_changed" };
      service.used_bytes = body.change.verified_total_bytes!;
      service.usage_total_bytes = service.used_bytes;
      service.usage_error = null;
      service.last_usage_sync_at = changedAt;
    } else if (body.change.action === "renew")
      service.expires_at = new Date(
        Math.max(Date.now(), Date.parse(service.expires_at)) + Number(body.change.days) * 86400000
      ).toISOString();
    else {
      service.desired_status = body.change.action === "pause" ? "paused" : "active";
      service.status = service.desired_status === "paused" ? "paused" : "pending";
    }
    service.revision++;
    service.sync_pending = true;
    const plan =
      plans.find((item) => item.id === service.plan_id) ||
      plans[service.resource_type === "dedicated" ? 1 : 0];
    const order: ServiceOrder = {
      id: id(),
      user_id: service.user_id,
      service_id: service.id,
      actor_id: 42,
      kind: body.change.action,
      created_at: changedAt,
      snapshot: {
        terms: { ...plan.terms, name: service.name },
        plan_id: service.plan_id,
        plan_revision: service.plan_revision,
        starts_at: service.starts_at,
        expires_at: service.expires_at,
        quota_bytes: service.quota_bytes,
        used_bytes: service.used_bytes,
        desired_status: service.desired_status,
        before,
        change: body.change,
        revision: service.revision,
        fulfillment: "manual",
      },
    };
    orders.unshift(order);
    requests.set(key, service);
    return { ok: true, service, order, duplicate: false };
  }
  if (/^\/admin\/services\/[^/]+\/deliver$/.test(route) && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServiceDeliverBody"];
    const service = services.find(
      (item) => item.id === route.split("/")[3] && item.user_id === body.user_id
    );
    if (!service) return { ok: false, error: "service_not_found" };
    const key = `${body.user_id}:${body.idempotency_key}`;
    if (requests.has(key)) return { ok: true, service, duplicate: true };
    if (service.revision !== body.expected_revision)
      return { ok: false, error: "service_revision_changed" };
    if (
      service.connection_state !== "pending" ||
      !service.last_usage_sync_at ||
      service.usage_error ||
      service.sync_pending ||
      (service.resource_type === "dedicated" && !service.exit_verified)
    )
      return { ok: false, error: "service_not_deliverable" };
    service.connection_state = "ready";
    service.status = "active";
    service.sync_confirmed_at = new Date().toISOString();
    service.revision++;
    requests.set(key, service);
    const plan =
      plans.find((item) => item.id === service.plan_id) ||
      plans[service.resource_type === "dedicated" ? 1 : 0];
    const order: ServiceOrder = {
      id: id(),
      user_id: service.user_id,
      service_id: service.id,
      actor_id: 42,
      kind: "deliver",
      created_at: service.sync_confirmed_at,
      snapshot: {
        terms: structuredClone(plan.terms),
        plan_revision: service.plan_revision,
        starts_at: service.starts_at,
        expires_at: service.expires_at,
        quota_bytes: service.quota_bytes,
      },
    };
    orders.unshift(order);
    return { ok: true, service, order, duplicate: false };
  }
  if (/^\/admin\/services\/[^/]+\/delete$/.test(route) && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServiceDeleteBody"];
    const service = services.find(
      (item) => item.id === route.split("/")[3] && item.user_id === body.user_id
    );
    if (!service) return { ok: false, error: "service_not_found" };
    if (service.revision !== body.expected_revision)
      return { ok: false, error: "service_revision_changed" };
    if (service.replacement_order_id) return { ok: false, error: "exit_replacement_in_progress" };
    const exit = exits.find((item) => item.service_id === service.id);
    if (exit) {
      exit.enabled = false;
      exit.service_id = null;
      exit.verified_at = null;
      exit.reclaim_pending = true;
      exit.revision++;
    }
    for (const list of [orders, exitAudit]) {
      for (let i = list.length - 1; i >= 0; i--)
        if (list[i].service_id === service.id) list.splice(i, 1);
    }
    for (const [key, value] of requests) if (value.id === service.id) requests.delete(key);
    for (const [key, value] of activationReceipts)
      if (value.order.service_id === service.id) activationReceipts.delete(key);
    services.splice(services.indexOf(service), 1);
    return { ok: true, deleted: true };
  }
  if (/^\/admin\/services\/[^/]+\/revoke$/.test(route) && method === "POST") {
    const body = jsonBody(options) as components["schemas"]["ServiceRevokeBody"];
    const service = services.find(
      (item) => item.id === route.split("/")[3] && item.user_id === body.user_id
    );
    if (!service) return { ok: false, error: "service_not_found" };
    const key = `${body.user_id}:${body.idempotency_key}`;
    if (requests.has(key)) return { ok: true, service, duplicate: true };
    if (service.revision !== body.expected_revision)
      return { ok: false, error: "service_revision_changed" };
    service.desired_status = "cancelled";
    service.status = "cancelled";
    service.sync_pending = true;
    service.sync_error = "service_revoke_pending";
    if (scenario === "cancelled-reconciliation") {
      service.used_bytes = 500;
      service.usage_total_bytes = 500;
      service.usage_error = "panel_usage_regressed";
    }
    service.revision++;
    requests.set(key, service);
    const plan =
      plans.find((item) => item.id === service.plan_id) ||
      plans[service.resource_type === "dedicated" ? 1 : 0];
    const order = {
      id: id(),
      user_id: service.user_id,
      service_id: service.id,
      actor_id: 42,
      kind: "revoke",
      created_at: new Date().toISOString(),
      snapshot: {
        terms: plan.terms,
        plan_revision: service.plan_revision,
        starts_at: service.starts_at,
        expires_at: service.expires_at,
        reason: body.reason,
      },
    };
    orders.unshift(order);
    return { ok: true, service, order, duplicate: false };
  }
  if (route === "/admin/service-orders") {
    if (scenario === "history-orders-retry" && !orderFailureShown) {
      orderFailureShown = true;
      return { ok: false, error: "unavailable" };
    }
    const owner =
      url.searchParams.get("deleted") === "true" ? null : Number(url.searchParams.get("user_id"));
    const selected = url.searchParams.get("service_id");
    const rows = orders.filter(
      (order) => order.user_id === owner && (!selected || order.service_id === selected)
    );
    return { ok: true, orders: rows.slice(offset, offset + limit), total: rows.length };
  }
  if (route === "/admin/services" || route === "/services") {
    if (route === "/admin/services" && url.searchParams.get("deleted") === "true") {
      if (scenario === "history-retry" && !historyFailureShown) {
        historyFailureShown = true;
        return { ok: false, error: "unavailable" };
      }
      const rows = scenario === "history-empty" ? [] : archived;
      return { ok: true, services: rows.slice(offset, offset + limit), total: rows.length };
    }
    const owner = Number(url.searchParams.get("user_id") || 0);
    const rows = services.filter(
      (item) => item.user_id === (route === "/services" ? demoOwner : owner)
    );
    const visible =
      route === "/services" && url.searchParams.get("connectable") === "true"
        ? rows.filter((item) => item.status === "active" && !item.sync_pending)
        : rows;
    if (route === "/services" && url.searchParams.get("count_only") === "true")
      return {
        ok: true,
        services: [],
        total: visible.length,
        expiring_count: visible.filter((s) => serviceExpiringSoon(s, Date.now())).length,
      };
    return { ok: true, services: visible.slice(offset, offset + limit), total: visible.length };
  }
  return undefined;
}
