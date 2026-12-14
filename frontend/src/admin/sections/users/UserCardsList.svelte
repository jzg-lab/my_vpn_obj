<script lang="ts">
  import UserMobileCard from "./UserMobileCard.svelte";
  import type { AdminUser } from "$lib/admin/stores/usersStore";
  import type { AdminBadgeVariant } from "$components/patterns/admin/types";

  type TranslateFn = (key: string, params?: Record<string, unknown>, fallback?: string) => string;
  type TrafficBadge =
    | {
        state?: string;
        used_bytes?: number | string | null;
        limit_bytes?: number | string | null;
      }
    | null
    | undefined;

  let {
    at,
    users,
    onopen,
    resolvedAvatarUrl,
    panelStatusBadge,
    userInitials,
    userDisplayName,
    userSecondaryName,
    premiumTrafficBadgeVariant,
    premiumTrafficBadgeText,
    maximum,
    rowPaymentsTotal,
    rowBalance,
    userBalanceEnabled,
    partnerBalanceEnabled,
    fmtDateShort,
  }: {
    at: TranslateFn;
    users: readonly AdminUser[];
    onopen: (user: AdminUser) => void;
    resolvedAvatarUrl: (user: AdminUser) => string;
    panelStatusBadge: (user: AdminUser) => { label?: string; variant?: AdminBadgeVariant };
    userInitials: (user: AdminUser) => string;
    userDisplayName: (user: AdminUser) => string;
    userSecondaryName: (user: AdminUser) => string;
    premiumTrafficBadgeVariant: (pt: TrafficBadge) => AdminBadgeVariant;
    premiumTrafficBadgeText: (pt: TrafficBadge) => string;
    maximum: number;
    rowPaymentsTotal: (user: AdminUser) => string;
    rowBalance: (user: AdminUser, source: "user" | "partner") => string;
    userBalanceEnabled: boolean;
    partnerBalanceEnabled: boolean;
    fmtDateShort: (value: string | null | undefined) => string;
  } = $props();
</script>

{#each users as user (user.user_id)}
  <UserMobileCard
    {at}
    {user}
    onopen={() => onopen(user)}
    {resolvedAvatarUrl}
    {panelStatusBadge}
    {userInitials}
    {userDisplayName}
    {userSecondaryName}
    {premiumTrafficBadgeVariant}
    {premiumTrafficBadgeText}
    {maximum}
    {rowPaymentsTotal}
    {rowBalance}
    {userBalanceEnabled}
    {partnerBalanceEnabled}
    {fmtDateShort}
  />
{/each}
