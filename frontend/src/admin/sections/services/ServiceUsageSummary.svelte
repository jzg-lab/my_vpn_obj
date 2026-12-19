<script lang="ts">
  import { serviceDisplayStatus } from "$lib/webapp/independentServices";
  import { AdminBadge, AdminEntityLink } from "$components/patterns/admin/index.js";
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import { serviceBytes, type UserService, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceUsage, serviceDate, serviceResetState } from "$lib/webapp/independentServices";
  import type { Snippet } from "svelte";
  import { consoleServiceErrorKey } from "$lib/admin/consoleServiceOperations";
  let {
    service,
    at,
    children,
  }: { service: UserService; at: ServiceTranslate; children?: Snippet } = $props();
  const problem = $derived(service.preparation_error || service.usage_error || service.sync_error);
  const usage = $derived(serviceUsage(service));
  const reset = $derived(serviceResetState(service));
</script>

<div class="quota">
  <header>
    <h3>{service.name}</h3>
    <AdminBadge wrap variant={serviceDisplayStatus(service) === "active" ? "success" : "muted"}>
      {at(`services_status_${serviceDisplayStatus(service)}`)}
    </AdminBadge>
  </header>
  <AdminEntityLink kind="code" label={`…${service.id.slice(-8)}`} title={service.id} />
  <div class="quota-main">
    <div class="quota-visual" aria-label={at("services_used")}>
      <UsageRing
        percent={usage.percent}
        size={76}
        warning={Boolean(service.usage_error)}
        unknownLabel={at("console_unknown")}
        ariaLabel={`${at("services_used")}: ${usage.percent === null ? at("console_unknown") : `${usage.percent.toFixed(1)}%`}`}
      />
      <div class="quota-amounts">
        <div>
          <span>{at("services_used")}</span><strong
            ><span
              >{usage.percent === null
                ? at("console_unknown")
                : serviceBytes(service.used_bytes)}</span
            >
            / <span>{serviceBytes(service.quota_bytes)}</span></strong
          >
        </div>
        <div>
          <span>{at("services_remaining")}</span><strong
            >{usage.remaining === null
              ? at("console_unknown")
              : serviceBytes(usage.remaining)}</strong
          >
        </div>
        {#if usage.percent === null}<p>
            {at(service.usage_error ? "services_usage_unconfirmed" : "services_usage_missing")}
          </p>{/if}
      </div>
    </div>
    <div class="quota-meta">
      <p>{at("console_visual_cycle")}: {at(`services_${service.traffic_rule}`)}</p>
      <p>
        {at("services_last_sync")}: {service.last_usage_sync_at
          ? serviceDate(service.last_usage_sync_at)
          : at("services_never_synced")}
      </p>
      {#if service.traffic_rule === "monthly"}<p>
          {at("services_next_reset")}: {reset === "ended"
            ? at("services_no_further_reset")
            : reset === "expires_first"
              ? at("services_expires_before_reset")
              : reset === "scheduled"
                ? serviceDate(service.cycle_ends_at)
                : at("console_unknown")}
        </p>{/if}
      <p>{at("services_expires")}: {serviceDate(service.expires_at)}</p>
      <p>{at("console_delivery")}: {at(`console_connection_${service.connection_state}`)}</p>
      {#if service.exit_ip}<p>
          {at("services_exit_ip")}: {service.exit_ip} · {at(
            service.exit_verified ? "services_verified" : "services_unverified"
          )}
        </p>{/if}
    </div>
  </div>
  {#if !service.delete_pending}
    {#if service.status === "pending"}
      <p role="status">
        {at(
          service.automatic_delivery
            ? problem
              ? consoleServiceErrorKey(problem)
              : "services_auto_hint"
            : "services_pending_hint"
        )}
      </p>
    {/if}
    {#if service.sync_error || service.sync_pending}<p role="status">
        {at(service.sync_error ? "services_sync_retrying" : "services_sync_pending")}
      </p>{/if}
    {#if usage.overage !== null && usage.overage > 0}<p role="status">
        {at("services_usage_overage", { amount: serviceBytes(usage.overage) })}
      </p>{/if}
    {#if service.cycle_pending}<p role="status">{at("services_cycle_pending")}</p>{/if}
    {#if ["panel_usage_regressed", "panel_usage_reset"].includes(service.usage_error ?? "")}
      <p role="status">{at("services_usage_reconcile")}</p>
    {/if}
  {/if}
  {#if service.usage_error && service.last_usage_sync_at}<p role="status">
      {at("services_usage_stale")}
    </p>{/if}
  {#if children}<footer>{@render children()}</footer>{/if}
</div>

<style>
  .quota {
    container-type: inline-size;
    display: grid;
    gap: 10px;
    align-content: start;
    overflow-wrap: anywhere;
    min-width: 0;
    padding: 20px;
    border: 1px solid var(--admin-border);
    border-radius: 14px;
    background: var(--admin-surface);
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: space-between;
  }
  footer {
    border-top: 1px solid var(--admin-border);
    margin-top: 4px;
    padding-top: 12px;
  }
  h3,
  p {
    margin: 0;
  }
  p {
    font-size: 12px;
    color: var(--admin-muted);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .quota :global(.admin-badge) {
    justify-self: start;
  }
  .quota-main,
  .quota-meta {
    display: grid;
    min-width: 0;
    gap: 10px;
  }
  .quota-meta {
    gap: 5px;
  }
  .quota-visual {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }
  .quota-amounts {
    display: grid;
    flex: 1;
    gap: 8px;
    min-width: 0;
  }
  .quota-amounts > div {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 8px;
  }
  .quota-amounts strong {
    margin-inline-start: auto;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    text-align: end;
    overflow-wrap: anywhere;
  }
  .quota-amounts strong span {
    white-space: nowrap;
  }
  @container (min-width: 560px) {
    .quota-main {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 32px;
      align-items: center;
    }
    .quota-meta {
      padding-inline-start: 24px;
      border-inline-start: 1px solid var(--admin-border);
    }
  }
  @container (max-width: 310px) {
    .quota-visual {
      gap: 10px;
    }
    .quota-amounts > div {
      font-size: 12px;
    }
    .quota-amounts strong {
      font-size: 13px;
    }
  }
</style>
