<script lang="ts">
  import { CalendarDays } from "$components/ui/icons.js";
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import { serviceBytes, type UserService, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceUsage, serviceDate } from "$lib/webapp/independentServices";
  let {
    service,
    at,
    compact = false,
  }: { service: UserService; at: ServiceTranslate; compact?: boolean } = $props();
  const usage = $derived(serviceUsage(service));
  const cycle = $derived(at(`services_${service.traffic_rule}`));
  const unavailable = $derived(usage.percent === null);
  const showLast = $derived(Boolean(service.usage_error || service.cycle_pending));
</script>

<div class="plan-meter" class:compact>
  <UsageRing
    percent={usage.percent}
    size={compact ? 76 : 106}
    secondary={service.traffic_rule === "total"}
    warning={showLast}
    danger={service.status === "exhausted"}
    caption={compact || unavailable || cycle.length > 12 ? "" : cycle}
    unknownLabel={at("console_unknown")}
    ariaLabel={`${at("services_used")}: ${usage.percent === null ? at("console_unknown") : `${usage.percent.toFixed(1)}%`}`}
  />
  <div class="meter-facts">
    <strong><span>{cycle}</span> {serviceBytes(service.quota_bytes)}</strong>
    <div class="amounts">
      <span
        >{at("services_used")}
        <b>{unavailable ? at("console_unknown") : serviceBytes(service.used_bytes)}</b></span
      >
      <span
        >{at("services_remaining")}
        <b>{usage.remaining === null ? at("console_unknown") : serviceBytes(usage.remaining)}</b
        ></span
      >
    </div>
    <div class="expiry" title={at("services_expires")}>
      <CalendarDays size={14} aria-hidden="true" />
      <span
        >{at("console_expiry_short")}
        <time datetime={service.expires_at}>{serviceDate(service.expires_at)}</time></span
      >
    </div>
  </div>
</div>
{#if unavailable || showLast || (usage.overage ?? 0) > 0}
  <div class="meter-alert">
    {#if unavailable}{at(
        service.usage_error ? "services_usage_unconfirmed" : "services_usage_missing"
      )}
    {:else if service.usage_error}{at("services_usage_stale")}{/if}
    {#if service.cycle_pending}{at("console_customers_cycle_pending")}{/if}
    {#if showLast && service.last_usage_sync_at}{at("services_last_sync")} · {serviceDate(
        service.last_usage_sync_at
      )}{/if}
    {#if usage.overage}{at("services_usage_overage", { amount: serviceBytes(usage.overage) })}{/if}
  </div>
{/if}

<style>
  .plan-meter {
    display: flex;
    gap: clamp(14px, 1.6vw, 26px);
    align-items: center;
    min-width: 0;
    flex: 1;
  }
  .meter-facts {
    display: grid;
    gap: 10px;
    min-width: 0;
    font-size: 14px;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .meter-facts strong {
    font-size: 16px;
    font-weight: 600;
  }
  .meter-facts strong span {
    font-weight: 500;
  }
  .amounts,
  .expiry {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    align-items: center;
  }
  .amounts {
    color: var(--admin-muted);
  }
  .amounts b {
    color: var(--admin-text);
    font-weight: 550;
  }
  .amounts span + span:before {
    content: "/";
    color: var(--admin-border-strong);
    margin-right: 5px;
  }
  .expiry {
    color: var(--admin-muted);
    font-size: 13px;
    gap: 6px;
    flex-wrap: nowrap;
  }
  .expiry :global(svg) {
    flex-shrink: 0;
  }
  .compact {
    gap: 12px;
  }
  .compact .meter-facts {
    font-size: 12px;
    gap: 6px;
  }
  .compact .meter-facts strong {
    font-size: 14px;
  }
  .compact .expiry {
    font-size: 12px;
  }
  .meter-alert {
    font-size: 12px;
    line-height: 1.55;
    color: var(--warning-text);
    background: var(--warning-soft);
    padding: 7px 10px;
    border-radius: 6px;
    overflow-wrap: anywhere;
  }
  @media (max-width: 520px) {
    .plan-meter {
      gap: 10px;
    }
    .meter-facts {
      font-size: 13px;
      gap: 6px;
    }
    .meter-facts strong {
      font-size: 14px;
    }
    .expiry {
      font-size: 12px;
    }
    .amounts span + span:before {
      content: none;
    }
    .amounts {
      column-gap: 10px;
    }
  }
</style>
