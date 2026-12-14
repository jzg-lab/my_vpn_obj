<script lang="ts">
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import { serviceBytes } from "$lib/admin/servicePlans";
  import {
    serviceUsage,
    serviceResetState,
    serviceDate,
    serviceExpiringSoon,
    type UserService,
  } from "$lib/webapp/independentServices";
  import type { Translate } from "$lib/webapp/types";
  let {
    service,
    t,
    compact,
    readAt,
  }: { service: UserService; t: Translate; compact: boolean; readAt: string } = $props();
  const usage = $derived(serviceUsage(service));
  const reset = $derived(serviceResetState(service));
</script>

<div class="service-usage-visual" aria-label={t("wa_services_usage_amount")}>
  <UsageRing
    percent={usage.percent}
    size={96}
    warning={Boolean(service.usage_error)}
    danger={usage.remaining === 0}
    caption={t("wa_services_usage_percent")}
    unknownLabel={t("wa_services_usage_unknown")}
    ariaLabel={`${t("wa_services_usage_amount")}: ${usage.percent === null ? t("wa_services_usage_unknown") : `${usage.percent.toFixed(1)}%`}`}
  />
  <div class="service-usage-values">
    <div>
      <span>
        {t(
          service.usage_error && service.last_usage_sync_at
            ? "wa_services_remaining_confirmed"
            : "wa_services_remaining"
        )}
      </span>
      <strong data-service-remaining class:exhausted={usage.remaining === 0}>
        {usage.remaining === null ? t("wa_services_usage_unknown") : serviceBytes(usage.remaining)}
      </strong>
    </div>
    <div>
      <span>
        {t(
          service.usage_error && service.last_usage_sync_at
            ? "wa_services_usage_amount_confirmed"
            : "wa_services_usage_amount"
        )}
      </span>
      <strong data-service-usage>
        {usage.remaining === null
          ? t("wa_services_usage_unknown")
          : compact
            ? serviceBytes(service.used_bytes)
            : `${serviceBytes(service.used_bytes)} / ${serviceBytes(service.quota_bytes)}`}
      </strong>
    </div>
    {#if usage.percent !== null}<progress
        value={usage.percent}
        class:exhausted={usage.remaining === 0}
        class:unconfirmed={Boolean(service.usage_error)}
        max="100"
        aria-label={t("wa_services_usage_amount")}
      ></progress>{/if}
  </div>
</div>
{#if service.usage_error && service.last_usage_sync_at}<small data-service-confirmed
    >{t("wa_services_confirmed_at", {
      time: serviceDate(service.last_usage_sync_at),
    })}</small
  >{/if}
<dl class="service-facts">
  <div>
    <dt>{t("wa_services_quota")}</dt>
    <dd>{serviceBytes(service.quota_bytes)} · {t(`wa_services_rule_${service.traffic_rule}`)}</dd>
  </div>
  <div>
    <dt>{t("wa_services_expires")}</dt>
    <dd>
      {serviceDate(service.expires_at)}{#if serviceExpiringSoon(service, Date.parse(readAt))}<small
          >{t("wa_services_expiry_reminder")}</small
        >{/if}
    </dd>
  </div>
  {#if !compact && service.traffic_rule === "monthly"}
    <div>
      <dt>{t("wa_services_next_reset")}</dt>
      <dd data-service-reset>
        {reset === "ended"
          ? t("wa_services_no_further_reset")
          : reset === "expires_first"
            ? t("wa_services_expires_before_reset")
            : reset === "scheduled"
              ? serviceDate(service.cycle_ends_at)
              : t("wa_services_usage_unknown")}
      </dd>
    </div>
  {/if}
  {#if compact && service.resource_type === "dedicated"}<div>
      <dt>{t("wa_services_exit")}</dt>
      <dd>
        {service.exit_ip || t("wa_services_exit_pending")}
        {#if service.exit_ip}<small
            >{t(
              service.exit_verified ? "wa_services_exit_verified" : "wa_services_exit_pending"
            )}</small
          >{/if}
      </dd>
    </div>{/if}
</dl>
{#if usage.overage !== null && usage.overage > 0}<p class="service-warning">
    {t("wa_services_overage", { amount: serviceBytes(usage.overage) })}
  </p>{/if}
{#if !compact}<p class="service-sync">
    {t("wa_services_last_sync")}: {service.last_usage_sync_at
      ? serviceDate(service.last_usage_sync_at)
      : t("wa_services_not_synced")}
  </p>{/if}
{#if usage.remaining === null && !(compact && service.usage_error)}<p
    class="service-sync"
    class:compact-status={compact}
    role="status"
  >
    {t("wa_services_usage_missing")}
  </p>{/if}
{#if service.cycle_pending}<p
    class="service-sync"
    class:compact-status={compact}
    class:warning-note={compact}
    role="status"
  >
    {t("wa_services_cycle_pending")}
  </p>{/if}
{#if service.sync_pending}<p
    class="service-sync"
    class:compact-status={compact}
    class:warning-note={compact}
    role="status"
  >
    {t(compact ? "wa_services_change_pending_short" : "wa_services_change_pending")}
  </p>{/if}
{#if service.usage_error}<p
    class="service-sync"
    class:compact-status={compact}
    class:warning-note={compact}
    role="status"
  >
    {t(
      compact && !service.last_usage_sync_at
        ? "wa_services_usage_check_failed_short"
        : service.last_usage_sync_at
          ? "wa_services_usage_stale"
          : "wa_services_usage_unconfirmed"
    )}
  </p>{/if}

<style>
  .service-usage-visual {
    display: flex;
    align-items: center;
    gap: 16px;
    min-width: 0;
  }
  .service-usage-values {
    display: grid;
    flex: 1;
    gap: 7px;
    min-width: 0;
  }
  .service-usage-values > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .service-usage-values span,
  dt,
  small {
    font-size: 12px;
    color: var(--muted);
  }
  .service-usage-values strong {
    font-size: 15px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .service-usage-values strong[data-service-remaining] {
    font-size: 20px;
    line-height: 1.25;
    font-weight: 700;
    color: var(--accent-readable);
  }
  .service-usage-values strong[data-service-remaining].exhausted {
    color: var(--danger-text);
  }
  .service-usage-values progress {
    margin-top: 4px;
    height: 6px;
  }
  .service-facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin: 0;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  .service-facts > div:nth-child(odd):last-child {
    grid-column: 1 / -1;
  }
  dd {
    margin: 3px 0 0;
    overflow-wrap: anywhere;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.5;
  }
  small {
    display: block;
    overflow-wrap: anywhere;
    line-height: 1.5;
  }
  p {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .service-warning,
  .compact-status {
    padding: 8px 10px;
    background: var(--panel-2);
    border-radius: 6px;
  }
  .service-warning {
    color: var(--danger);
    background: var(--danger-soft);
  }
  .warning-note {
    background: var(--warning-soft);
    color: var(--warning-text);
  }
  @media (max-width: 360px) {
    .service-usage-visual {
      gap: 9px;
    }
    .service-usage-values > div {
      gap: 2px;
    }
    .service-usage-values strong[data-service-remaining] {
      font-size: 17px;
    }
  }
</style>
