<script lang="ts">
  import { Activity, Blocks, Globe2, Users } from "$components/ui/icons.js";
  import { AdminBadge, AdminButton } from "$components/patterns/admin";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import type { ConsoleSummary } from "$lib/admin/consoleServices";
  let {
    at,
    summary,
    summaryLoading,
    localFailed,
    openSection,
    showUsage,
  }: {
    at: ServiceTranslate;
    summary: ConsoleSummary | null;
    summaryLoading: boolean;
    localFailed: boolean;
    openSection: (section: string) => void;
    showUsage: () => void;
  } = $props();
  const amount = $derived(
    summary?.usage.confirmed_used_bytes == null
      ? at("console_unknown")
      : serviceBytes(summary.usage.confirmed_used_bytes)
  );
</script>

{#if localFailed}<p class="summary-loading" role="alert">
    {at(summary ? "console_refresh_failed" : "console_local_failed")}
  </p>{/if}
{#if summary}
  <div class="summary-grid">
    <section class="summary-card" data-console-summary="customers">
      <div class="summary-card-title">
        <Users size={17} aria-hidden="true" />
        <h3>{at("console_customers")}</h3>
      </div>
      <AdminButton
        class="summary-value"
        variant="ghost"
        aria-label={`${at("console_customers")} ${summary.customers.total}`}
        onclick={() => openSection("users")}>{summary.customers.total}</AdminButton
      >
      <p class="summary-detail">
        {at("console_with_services")}: <strong>{summary.customers.with_services}</strong>
        <span>·</span>
        {at("console_banned")}: <strong>{summary.customers.banned}</strong>
      </p>
      <progress
        value={summary.customers.with_services}
        max={Math.max(1, summary.customers.total)}
        aria-label={`${at("console_with_services")}: ${summary.customers.with_services}`}
      ></progress>
    </section>
    <section class="summary-card" data-console-summary="services">
      <div class="summary-card-title">
        <Blocks size={17} aria-hidden="true" />
        <h3>{at("console_services")}</h3>
      </div>
      <AdminButton
        class="summary-value"
        variant="ghost"
        aria-label={`${at("console_services")} ${summary.services.total}`}
        onclick={() => openSection("services")}>{summary.services.total}</AdminButton
      >
      <div class="summary-progress-list">
        <div>
          <span>{at("console_entitlement_valid")}</span>
          <strong>{summary.services.entitlement_valid}</strong>
        </div>
        <progress
          value={summary.services.entitlement_valid}
          max={Math.max(1, summary.services.total)}
          aria-label={`${at("console_entitlement_valid")}: ${summary.services.entitlement_valid}`}
        ></progress>
        <div>
          <span>{at("console_delivery_ready")}</span>
          <strong>{summary.services.delivery_ready}</strong>
        </div>
        <progress
          class="ready"
          value={summary.services.delivery_ready}
          max={Math.max(1, summary.services.total)}
          aria-label={`${at("console_delivery_ready")}: ${summary.services.delivery_ready}`}
        ></progress>
      </div>
    </section>
    <section class="summary-card" data-console-summary="usage">
      <div class="summary-card-title">
        <Activity size={17} aria-hidden="true" />
        <h3>{at("console_usage_aggregate")}</h3>
      </div>
      <AdminButton
        class="summary-value summary-amount"
        variant="ghost"
        aria-label={`${at("console_usage_aggregate")} ${amount}`}
        onclick={showUsage}>{amount}</AdminButton
      >
      <p class="summary-detail">
        {at("console_samples", {
          sampled: summary.usage.services_sampled,
          total: summary.usage.services_total,
        })}
        <AdminBadge variant={summary.usage.availability === "available" ? "success" : "warning"}
          >{at(`console_availability_${summary.usage.availability}`)}</AdminBadge
        >
      </p>
      <progress
        value={summary.usage.services_sampled}
        max={Math.max(1, summary.usage.services_total)}
        aria-label={at("console_samples", {
          sampled: summary.usage.services_sampled,
          total: summary.usage.services_total,
        })}
      ></progress>
    </section>
    <section class="summary-card" data-console-summary="exits">
      <div class="summary-card-title">
        <Globe2 size={17} aria-hidden="true" />
        <h3>{at("services_exits_title")}</h3>
      </div>
      <AdminButton
        class="summary-value"
        variant="ghost"
        aria-label={`${at("services_exits_title")} ${summary.exits.total}`}
        onclick={() => openSection("dedicated-exits")}>{summary.exits.total}</AdminButton
      >
      <p class="summary-detail">
        {at("console_exit_available")}: <strong>{summary.exits.available}</strong>
        <span>·</span>
        {at("console_exit_occupied")}: <strong>{summary.exits.occupied}</strong>
      </p>
      {#if summary.exits.pending_verification || summary.exits.pending_reclaim}
        <div class="summary-detail">
          {#if summary.exits.pending_verification}
            <AdminBadge variant="warning" wrap
              >{at("console_exit_pending_verification")}
              {summary.exits.pending_verification}</AdminBadge
            >
          {/if}
          {#if summary.exits.pending_reclaim}
            <AdminBadge variant="warning" wrap
              >{at("console_exit_pending_reclaim")} {summary.exits.pending_reclaim}</AdminBadge
            >
          {/if}
        </div>
      {/if}
      <progress
        value={summary.exits.available}
        max={Math.max(1, summary.exits.total)}
        aria-label={`${at("console_exit_available")}: ${summary.exits.available}`}
      ></progress>
    </section>
  </div>
{:else if summaryLoading}
  <p class="summary-loading" role="status">{at("loading")}</p>
{/if}

<style>
  .summary-loading {
    margin: -6px 0 0;
    color: var(--admin-muted);
    font-size: 12px;
  }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    min-width: 0;
  }
  .summary-card {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
    min-height: 142px;
    padding: 14px;
    border: 1px solid var(--overview-border);
    border-radius: 10px;
    background: var(--overview-surface);
  }
  .summary-card-title {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--admin-muted);
  }
  .summary-card-title :global(svg) {
    flex: 0 0 auto;
    color: var(--accent-readable, var(--accent));
  }
  .summary-card-title h3 {
    margin: 0;
    color: var(--admin-muted);
    font-size: 13px;
    font-weight: 600;
  }
  .summary-card :global(.summary-value) {
    justify-self: start;
    max-width: calc(100% + 8px);
    min-width: 0;
    height: auto;
    min-height: 36px;
    margin-inline-start: -8px;
    padding: 0 8px;
    color: var(--admin-text);
    font-size: clamp(24px, 2vw, 32px);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }
  .summary-card :global(.summary-amount) {
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: start;
    color: var(--accent-readable, var(--admin-text));
    font-size: clamp(20px, 1.7vw, 28px);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }
  .summary-detail {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
    margin: 0;
    color: var(--admin-muted);
    font-size: 11px;
    line-height: 1.5;
  }
  .summary-detail strong {
    color: var(--admin-text);
    font-variant-numeric: tabular-nums;
  }
  p.summary-detail :global(.admin-badge) {
    margin-inline-start: auto;
  }
  .summary-card progress {
    width: 100%;
    height: 5px;
    accent-color: var(--accent);
  }
  .summary-card progress.ready {
    accent-color: var(--success);
  }
  .summary-progress-list {
    display: grid;
    gap: 4px;
  }
  .summary-progress-list > div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    color: var(--admin-muted);
    font-size: 11px;
  }
  .summary-progress-list strong {
    color: var(--admin-text);
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 720px) {
    .summary-card {
      padding: 12px;
      gap: 6px;
      min-height: 120px;
    }
    .summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .summary-card-title {
      gap: 5px;
    }
    .summary-card-title h3 {
      font-size: 12px;
      line-height: 1.4;
    }
    .summary-detail span {
      display: none;
    }
    .summary-card :global(.summary-value) {
      min-height: 28px;
    }
    .summary-card :global(.summary-amount) {
      font-size: 18px;
    }
    p.summary-detail :global(.admin-badge) {
      margin-inline-start: 0;
      white-space: normal;
    }
    .summary-progress-list > div {
      align-items: center;
    }
    .summary-progress-list span {
      min-width: 0;
    }
    .summary-progress-list {
      min-width: 0;
    }
    .summary-card {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (min-width: 721px) and (max-width: 1120px) {
    .summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
