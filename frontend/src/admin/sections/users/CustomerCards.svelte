<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { AdminBadge, AdminButton } from "$components/patterns/admin";
  import { CheckCircle2 } from "$components/ui/icons.js";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import type { AdminUser } from "$lib/admin/stores/usersStore";
  import CustomerPlanPreview from "./CustomerPlanPreview.svelte";
  import CustomerServiceSummary from "./CustomerServiceSummary.svelte";
  import CustomerWeeklyUsage from "./CustomerWeeklyUsage.svelte";
  import ServiceActivationAction from "../services/ServiceActivationAction.svelte";
  import { getAdminApi } from "$lib/admin/context";
  const api = getAdminApi();
  let {
    at,
    users,
    onOpenUserCard,
    userDisplayName,
    userSecondaryName,
    maximum,
    onrefresh,
  }: {
    at: ServiceTranslate;
    users: readonly AdminUser[];
    onOpenUserCard: (id: unknown) => void;
    userDisplayName: (user: AdminUser) => string;
    userSecondaryName: (user: AdminUser) => string;
    maximum: number;
    onrefresh: () => void;
  } = $props();
  const narrow = new MediaQuery("max-width: 899px", false);
  let selectedId = $state<AdminUser["user_id"]>();
  let refreshRevision = $state(0);
  const selected = $derived(
    users.find((u) => u.user_id === selectedId) ?? (narrow.current ? undefined : users[0])
  );
  function refreshCustomerServices() {
    refreshRevision++;
    onrefresh();
  }
</script>

{#snippet preview(user: AdminUser)}
  {#key `${user.user_id}:${refreshRevision}`}
    <CustomerPlanPreview
      {at}
      userId={Number(user.user_id)}
      name={userDisplayName(user)}
      banned={Boolean(user.is_banned)}
      {onOpenUserCard}
      {onrefresh}
    />
  {/key}
{/snippet}
<div class="customer-workspace">
  <div class="customer-grid">
    {#each users as user (user.user_id)}
      {@const current = selected?.user_id === user.user_id}
      {@const summary = user.independent_services}
      <article class="customer-card" class:current data-user-id={user.user_id}>
        <header>
          <h3>
            <button
              type="button"
              aria-label={`${at("console_select_customer")} · ${userDisplayName(user)}`}
              aria-pressed={current}
              onclick={() => {
                selectedId = current && narrow.current ? undefined : user.user_id;
              }}
            >
              {userDisplayName(user)}
            </button>
          </h3>
          {#if summary}<AdminBadge wrap data-customer-service-total={summary.total}
              >{at("console_service_qty", { count: summary.total })}</AdminBadge
            >{/if}
        </header>
        <div class="status">
          {#if user.is_banned}<AdminBadge wrap variant="danger">{at("status_banned")}</AdminBadge>
          {:else}<AdminBadge wrap variant="success"
              ><CheckCircle2 size={13} aria-hidden="true" />{at(
                "console_customers_account_not_banned"
              )}</AdminBadge
            >{/if}
          {#if summary?.sync_error}<AdminBadge wrap variant="danger"
              >{at("console_customers_sync_error")} · {summary.sync_error}</AdminBadge
            >{/if}
          {#if summary && (summary.sync_pending || summary.cycle_pending)}<AdminBadge
              wrap
              variant="warning">{at("console_customers_pending")}</AdminBadge
            >{/if}
          {#if summary && (summary.sync_unobserved || summary.usage_unobserved)}<AdminBadge
              wrap
              variant="warning">{at("console_customers_unobserved")}</AdminBadge
            >{/if}
        </div>
        {#if summary?.usage_preview?.length}
          <div class="usage-bars">
            {#each summary.usage_preview as plan (plan.id)}
              <div class="bar">
                <div>
                  <strong>{plan.name} · {at(`services_${plan.traffic_rule}`)}</strong>
                  <span
                    >{at("console_label_usage", {
                      used: serviceBytes(plan.used_bytes),
                      quota: serviceBytes(plan.quota_bytes),
                    })}</span
                  >
                </div>
                <progress
                  value={Math.min(100, (100 * plan.used_bytes) / plan.quota_bytes)}
                  max="100"
                  class:secondary={plan.traffic_rule === "total"}
                  aria-label={`${plan.name} · ${at("services_used")}`}
                ></progress>
              </div>
            {/each}
          </div>
        {:else if !summary}
          <span class="admin-muted" data-customer-summary-unknown
            >{at("console_customers_summary_unknown")}</span
          >
        {:else if summary.total}
          <span class="admin-muted"
            >{summary.remaining_plan && summary.remaining_bytes != null
              ? at("console_weekly_remaining", {
                  name: summary.remaining_plan,
                  amount: serviceBytes(summary.remaining_bytes),
                })
              : at("console_no_comparable_quota")}</span
          >
        {/if}
        <div class="more">
          <details>
            <summary
              >{at("console_weekly_usage")} · {summary?.weekly_bytes == null
                ? at("console_weekly_missing")
                : serviceBytes(summary.weekly_bytes)}</summary
            >
            <span>{userSecondaryName(user)} · {user.minishop_id}</span>
            <CustomerWeeklyUsage {at} {maximum} {summary} />
            <CustomerServiceSummary {at} {summary} />
          </details>
        </div>
        <footer>
          <span
            >{summary?.nearest_expiry
              ? at("console_nearest_expiry") +
                " " +
                serviceDate(summary.nearest_expiry).slice(0, 10)
              : userSecondaryName(user) || user.minishop_id}</span
          >
          <div class="actions">
            <ServiceActivationAction
              {api}
              {at}
              userId={Number(user.user_id)}
              banned={Boolean(user.is_banned)}
              onrefresh={refreshCustomerServices}
              oncreated={refreshCustomerServices}
            />
            <AdminButton
              size="sm"
              onclick={() => onOpenUserCard(user)}
              data-admin-action="open-customer">{at("console_open_customer")}</AdminButton
            >
          </div>
        </footer>
      </article>
      {#if narrow.current && current}{@render preview(user)}{/if}
    {/each}
  </div>
  {#if selected && !narrow.current}
    <div class="preview-dock">{@render preview(selected)}</div>
  {/if}
</div>

<style>
  .customer-workspace {
    display: grid;
    grid-template-columns: minmax(0, 2.06fr) minmax(323px, 1fr);
    gap: 20px;
    align-items: start;
    min-width: 0;
  }
  .preview-dock {
    position: sticky;
    top: 0;
    min-width: 0;
    max-height: calc(100dvh - var(--admin-header-h) - 52px);
    overflow: auto;
    overscroll-behavior: contain;
  }
  .customer-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
    min-width: 0;
  }
  .customer-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    padding: 22px 22px 18px;
    background: var(--panel);
    border: 1px solid var(--admin-border-strong);
    border-radius: 10px;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  .customer-card.current,
  .customer-card:has(h3 button:focus-visible) {
    border-color: var(--accent-readable);
    box-shadow: 0 0 0 1px var(--accent-readable);
  }
  .customer-card:hover {
    border-color: var(--accent);
  }
  header,
  footer,
  .status,
  .bar > div {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }
  h3,
  h3 button {
    margin: 0;
    padding: 0;
    color: var(--admin-text);
    font-size: 17px;
    line-height: 1.4;
    font-weight: 650;
    background: none;
    border: none;
    text-align: left;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  h3 button::after {
    position: absolute;
    content: "";
    inset: 0;
    cursor: pointer;
    border-radius: 10px;
  }
  header :global(.admin-badge) {
    border-radius: 5px;
  }
  .usage-bars,
  .bar {
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .bar {
    gap: 6px;
  }
  .bar > div {
    justify-content: space-between;
    gap: 4px 8px;
    font-size: 12px;
  }
  .bar strong {
    font-weight: 550;
  }
  .bar span,
  footer > span,
  .more {
    color: var(--admin-muted);
    font-size: 12px;
  }
  .bar progress {
    height: 8px;
  }
  .more {
    margin-top: auto;
    line-height: 1.6;
  }
  details {
    position: relative;
    width: fit-content;
    max-width: 100%;
    z-index: 1;
  }
  details[open] {
    display: grid;
    gap: 6px;
    width: 100%;
  }
  summary {
    cursor: pointer;
  }
  footer {
    justify-content: space-between;
    border-top: 1px solid var(--admin-border);
    padding-top: 13px;
  }
  footer > span {
    flex: 1 1 100px;
  }
  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  footer :global(.admin-btn) {
    position: relative;
    z-index: 1;
    min-height: 34px;
    padding-inline: 13px;
    color: var(--accent-readable);
  }
  @media (min-width: 900px) and (max-width: 1239px) {
    .customer-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .customer-workspace {
      grid-template-columns: minmax(0, 1.35fr) minmax(308px, 1fr);
    }
  }
  @media (max-width: 899px) {
    .customer-workspace,
    .customer-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .customer-card {
      padding: 16px;
      gap: 12px;
    }
    footer :global(.admin-btn) {
      min-height: 42px;
    }
    .actions {
      width: 100%;
      justify-content: stretch;
    }
    .actions :global(.admin-btn) {
      flex: 1 1 auto;
    }
  }
</style>
