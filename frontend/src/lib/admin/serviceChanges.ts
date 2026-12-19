import type { components } from "$lib/api/openapi.generated";
import { builtApiPath, type ApiClient } from "$lib/webapp/publicApi";
import type { UserService } from "./servicePlans";

export type ServiceChangeBody = components["schemas"]["ServiceChangeBody"];
export type ServiceAction = ServiceChangeBody["change"]["action"];

export function serviceChangeActions(
  service: Pick<UserService, "desired_status" | "connection_state" | "usage_error" | "traffic_rule">
): ServiceAction[] {
  if (service.connection_state === "revoked") return [];
  const reconciliation: ServiceAction[] =
    ["paused", "cancelled"].includes(service.desired_status) &&
    ["panel_usage_reset", "panel_usage_regressed"].includes(service.usage_error ?? "")
      ? ["reconcile_usage"]
      : [];
  const reset: ServiceAction[] =
    (service.traffic_rule === "monthly" || service.traffic_rule === "total") && !service.usage_error
      ? ["reset_usage"]
      : [];
  return service.desired_status === "cancelled"
    ? reconciliation
    : [
        "renew",
        ...reset,
        ...reconciliation,
        service.desired_status === "paused" ? "resume" : "pause",
      ];
}

export function canResetUsage(service: UserService): boolean {
  return (
    service.connection_state === "ready" &&
    service.desired_status !== "cancelled" &&
    service.status !== "expired" &&
    (service.traffic_rule === "total" ||
      (service.traffic_rule === "monthly" &&
        Boolean(service.cycle_ends_at && service.cycle_started_at))) &&
    !service.cycle_pending &&
    !service.usage_error &&
    !service.replacement_order_id
  );
}

const storageKey = (userId: number, serviceId: string) =>
  `my-vps-service-change:${userId}:${serviceId}`;

export function pendingServiceChange(
  storage: Storage,
  userId: number,
  serviceId: string
): ServiceChangeBody | null {
  const raw = storage.getItem(storageKey(userId, serviceId));
  if (!raw) return null;
  const body: unknown = JSON.parse(raw);
  if (
    !body ||
    typeof body !== "object" ||
    !("user_id" in body) ||
    body.user_id !== userId ||
    !("expected_revision" in body) ||
    typeof body.expected_revision !== "number" ||
    !Number.isSafeInteger(body.expected_revision) ||
    body.expected_revision < 1 ||
    !("idempotency_key" in body) ||
    typeof body.idempotency_key !== "string" ||
    !body.idempotency_key ||
    !("change" in body) ||
    !body.change ||
    typeof body.change !== "object"
  )
    throw new Error("services_storage_failed");
  const change = body.change;
  if (!("action" in change)) throw new Error("services_storage_failed");
  let terms: ServiceChangeBody["change"];
  if (change.action === "pause" || change.action === "resume" || change.action === "reset_usage") {
    let end: string | null = null;
    if (change.action === "reset_usage") {
      if (
        !("expected_cycle_ends_at" in change) ||
        (change.expected_cycle_ends_at !== null &&
          (typeof change.expected_cycle_ends_at !== "string" ||
            !Number.isFinite(Date.parse(change.expected_cycle_ends_at))))
      )
        throw new Error("services_storage_failed");
      end = change.expected_cycle_ends_at;
    }
    terms = {
      action: change.action,
      expected_cycle_ends_at: end,
      days: null,
      price: null,
      currency: null,
      verified_total_bytes: null,
      expected_raw_bytes: null,
      evidence: null,
    };
  } else if (
    change.action === "renew" &&
    "days" in change &&
    typeof change.days === "number" &&
    Number.isSafeInteger(change.days) &&
    change.days > 0 &&
    change.days <= 36500 &&
    "price" in change &&
    typeof change.price === "string" &&
    /^\d{1,12}(\.\d{1,2})?$/.test(change.price) &&
    "currency" in change &&
    typeof change.currency === "string" &&
    /^[A-Z]{3}$/.test(change.currency)
  ) {
    terms = {
      action: "renew",
      expected_cycle_ends_at: null,
      days: change.days,
      price: change.price,
      currency: change.currency,
      verified_total_bytes: null,
      expected_raw_bytes: null,
      evidence: null,
    };
  } else if (
    change.action === "reconcile_usage" &&
    "verified_total_bytes" in change &&
    typeof change.verified_total_bytes === "number" &&
    Number.isSafeInteger(change.verified_total_bytes) &&
    change.verified_total_bytes >= 0 &&
    "expected_raw_bytes" in change &&
    typeof change.expected_raw_bytes === "number" &&
    Number.isSafeInteger(change.expected_raw_bytes) &&
    change.expected_raw_bytes >= 0 &&
    "evidence" in change &&
    typeof change.evidence === "string" &&
    change.evidence.trim().length > 0 &&
    change.evidence.length <= 1000
  ) {
    terms = {
      action: "reconcile_usage",
      expected_cycle_ends_at: null,
      days: null,
      price: null,
      currency: null,
      verified_total_bytes: change.verified_total_bytes,
      expected_raw_bytes: change.expected_raw_bytes,
      evidence: change.evidence,
    };
  } else throw new Error("services_storage_failed");
  return {
    user_id: userId,
    expected_revision: body.expected_revision,
    idempotency_key: body.idempotency_key,
    change: terms,
  };
}

export async function submitServiceChange(
  api: ApiClient["api"],
  storage: Storage,
  serviceId: string,
  body: ServiceChangeBody
) {
  const key = storageKey(body.user_id, serviceId);
  storage.setItem(key, JSON.stringify(body));
  const response = await api(
    builtApiPath<"/api/admin/services/{service_id}/changes">(
      `/admin/services/${serviceId}/changes`
    ),
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  );
  if (response.ok && "service" in response) {
    storage.removeItem(key);
    return response.service;
  }
  if (
    "error" in response &&
    [
      "user_not_found",
      "service_not_found",
      "service_not_editable",
      "service_revision_changed",
      "service_state_unchanged",
      "account_banned",
      "idempotency_conflict",
      "idempotency_owner_changed",
      "invalid_payload",
      "invalid_renewal_date",
      "usage_reset_unavailable",
      "usage_reconciliation_changed",
      "usage_reconciliation_pause_required",
    ].includes(String(response.error))
  )
    storage.removeItem(key);
  throw response;
}
