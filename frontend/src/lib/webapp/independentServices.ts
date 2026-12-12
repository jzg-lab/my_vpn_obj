import type { components } from "$lib/api/openapi.generated.js";

export type UserService = components["schemas"]["UserServiceOut"];
export type CatalogPlan = components["schemas"]["ServiceCatalogPlanOut"];

// The server selects the business model; upstream demo fixtures can omit it.
export function independentServiceScreen(screen: string): string {
  return [
    "home",
    "install",
    "services",
    "settings",
    "security",
    "notifications",
    "support",
    "status",
    "admin",
  ].includes(screen)
    ? screen
    : "home";
}

export function serviceUsage(
  service: Pick<UserService, "used_bytes" | "quota_bytes" | "last_usage_sync_at">
) {
  if (!service.last_usage_sync_at) return { remaining: null, overage: null, percent: null };
  return {
    remaining: Math.max(0, service.quota_bytes - service.used_bytes),
    overage: Math.max(0, service.used_bytes - service.quota_bytes),
    percent: Math.min(100, Math.max(0, (service.used_bytes / service.quota_bytes) * 100)),
  };
}

export function serviceResetState(
  service: Pick<
    UserService,
    "traffic_rule" | "cycle_ends_at" | "expires_at" | "desired_status" | "status"
  >
): "not_monthly" | "unknown" | "ended" | "expires_first" | "scheduled" {
  if (service.traffic_rule !== "monthly") return "not_monthly";
  if (service.desired_status === "cancelled" || service.status === "expired") return "ended";
  if (!service.cycle_ends_at || !service.expires_at) return "unknown";
  const boundary = Date.parse(service.cycle_ends_at);
  const expiry = Date.parse(service.expires_at);
  if (!Number.isFinite(boundary) || !Number.isFinite(expiry)) return "unknown";
  return expiry <= boundary ? "expires_first" : "scheduled";
}

const serviceDateFormatter = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Shanghai",
});

export function serviceExpiringSoon(
  service: Pick<UserService, "desired_status" | "expires_at">,
  now: number
): boolean {
  const remaining = Date.parse(service.expires_at) - now;
  return service.desired_status !== "cancelled" && remaining > 0 && remaining <= 7 * 86400000;
}

export function serviceDate(value: string | null): string {
  return value ? serviceDateFormatter.format(new Date(value)) : "—";
}

export function serviceDisplayStatus(service: UserService): string {
  if (!service.automatic_delivery || service.replacement_order_id) return service.status;
  if (service.status !== "pending") {
    return service.status === "active" && service.sync_pending ? "syncing" : service.status;
  }
  if (service.resource_type === "dedicated" && !service.exit_verified)
    return service.exit_ip ? "verifying" : "allocating";
  if (
    service.preparation_error ||
    service.usage_error ||
    (service.sync_error &&
      !["service_delivery_pending", "panel_change_unconfirmed"].includes(service.sync_error))
  )
    return "setup_failed";
  return "activating";
}

export function serviceStatusKey(status: string): string {
  return `wa_services_status_${
    [
      "active",
      "pending",
      "expired",
      "exhausted",
      "paused",
      "cancelled",
      "account_banned",
      "syncing",
      "verifying",
      "allocating",
      "setup_failed",
      "activating",
    ].includes(status)
      ? status
      : "unknown"
  }`;
}

export function serviceNextStepKey(service: Pick<UserService, "status" | "sync_pending">): string {
  if (service.status === "active")
    return service.sync_pending ? "wa_services_next_sync" : "wa_services_next_import";
  if (service.status === "pending") return "wa_services_next_pending";
  if (service.status === "exhausted") return "wa_services_next_exhausted";
  if (service.status === "expired") return "wa_services_next_expired";
  return "wa_services_next_review";
}
