import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
import { consoleAccessDenied } from "./consoleServices";
import { withRoutePrefix } from "$lib/webapp/routes";
import type { ServicePlan } from "./servicePlans";

// Only current shared templates describe direct group membership. Existing service
// snapshots and dedicated pools have their own independent resource assignments.
export const planPageSize = 25;
export type PlanReference = ServicePlan & { page: number };
export type GroupPlans = Map<string, PlanReference[]> | "loading" | "unknown";

export async function readGroupPlans(
  api: ApiClient["api"],
  signal: AbortSignal,
  options: { propagateDenied?: boolean } = {}
): Promise<GroupPlans> {
  const byGroup = new Map<string, PlanReference[]>();
  const seen = new Set<string>();
  let expected: number | undefined;
  try {
    do {
      const { plans, total } = unwrap(
        await api(
          builtApiPath<"/api/admin/service-plans">(
            `/admin/service-plans?limit=200&offset=${seen.size}&archived=false`
          ),
          { signal }
        )
      );
      // A changed page boundary must not turn an incomplete read into "no templates".
      if (expected !== undefined && total !== expected) return "unknown";
      expected = total;
      if (!plans.length && seen.size < total) return "unknown";
      for (const plan of plans) {
        if (seen.has(plan.id)) return "unknown";
        seen.add(plan.id);
        if (plan.terms.resource_type !== "shared") continue;
        const ref = { ...plan, page: Math.floor((seen.size - 1) / planPageSize) };
        for (const id of new Set(plan.terms.squad_uuids)) {
          const matches = byGroup.get(id) ?? [];
          matches.push(ref);
          byGroup.set(id, matches);
        }
      }
    } while (seen.size < expected && !signal.aborted);
    return seen.size === expected ? byGroup : "unknown";
  } catch (error) {
    if (options.propagateDenied && consoleAccessDenied(error)) throw error;
    return "unknown";
  }
}

export function planHref(current: string, prefix: string, plan: PlanReference) {
  const url = new URL(current);
  url.pathname = withRoutePrefix("/admin/service-plans", prefix);
  for (const key of [
    "resource_id",
    "node_id",
    "service_id",
    "user_id",
    "action",
    "plans_archived",
    "plan_id",
    "plan_archive",
  ])
    url.searchParams.delete(key);
  url.searchParams.set("section", "service-plans");
  url.searchParams.set("plans_page", String(plan.page));
  url.searchParams.set("focus_plan", plan.id);
  return url.href;
}
