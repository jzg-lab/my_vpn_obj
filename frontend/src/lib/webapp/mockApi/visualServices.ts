// Explicit demo-only scenario for reviewing the customer, service and quota views together.
import { DATASET, type DemoAdminUser } from "./dataset";
import { GIB, type UserService } from "$lib/admin/servicePlans";
import { demoAdminUserById } from "./users";

export const demoAccounts = new Map<number, number>();

const undoNames: (() => void)[] = [];

export function resetVisualServices() {
  demoAccounts.clear();
  for (const restore of undoNames.splice(0).reverse()) restore();
}

export function visualServiceData(owner: number, base: UserService): UserService[] {
  resetVisualServices();
  const customers = [
    demoAdminUserById(owner),
    ...(DATASET.adminUsers ?? [])
      .filter((u) => u.user_id && Number(u.user_id) !== owner && !u.is_banned)
      .slice(0, 3),
  ];
  const ids = customers.map((customer, i) => {
    const userId = i === 0 ? owner : Number(customer?.user_id);
    demoAccounts.set(userId, [28, 17, 11, 0][i] * GIB);
    const values = {
      first_name: "Demo customer 0" + (i + 1),
      last_name: "",
      username: "demo_0" + (i + 1),
    };
    const detail = DATASET.adminUserDetails?.[String(userId)]?.user;
    for (const target of [customer, detail]) {
      if (!target) continue;
      const original = {
        first_name: target.first_name,
        last_name: target.last_name,
        username: target.username,
      };
      undoNames.push(() => Object.assign(target, original));
      Object.assign(target, values);
    }
    return userId;
  });
  const stamp = "2026-12-14T04:00:00Z";
  return (
    [
      [0, "Hong Kong Lite", 100, 23.4, "monthly", "2027-01-11"],
      [0, "Japan Standard", 200, 118.2, "total", "2027-02-03"],
      [1, "US Home", 200, 42, "monthly", "2027-02-18"],
      [2, "Dedicated exit demo", 100, 29.3, "monthly", "2027-01-30"],
    ] as const
  ).map(([user, name, quota, used, traffic_rule, expires], i) => ({
    ...base,
    id: String(40 - i).padStart(32, "0"),
    user_id: ids[user],
    name,
    traffic_rule,
    plan_id: i === 3 ? "2".repeat(32) : i === 0 ? "1".repeat(32) : String(i + 6).repeat(32),
    expires_at: expires + "T04:00:00Z",
    quota_bytes: quota * GIB,
    used_bytes: Math.round(used * GIB),
    starts_at: "2026-12-01T04:00:00Z",
    cycle_started_at: traffic_rule === "monthly" ? "2026-12-01T04:00:00Z" : null,
    cycle_ends_at: traffic_rule === "monthly" ? "2027-01-01T04:00:00Z" : null,
    last_usage_sync_at: stamp,
    sync_confirmed_at: stamp,
    resource_type: i === 3 ? "dedicated" : "shared",
    exit_ip: i === 3 ? "192.0.2.10" : null,
    sync_pending: i === 2,
    usage_total_bytes: Math.round(used * GIB),
    connection_state: i === 2 ? "pending" : "ready",
    status: "active",
  }));
}
export function visualCustomers(users: DemoAdminUser[]) {
  return demoAccounts.size ? users.filter((user) => demoAccounts.has(Number(user.user_id))) : users;
}
