<script lang="ts">
  import { serviceDisplayStatus } from "$lib/webapp/independentServices";
  import { AdminBadge, AdminEntityLink } from "$components/patterns/admin/index.js";
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import { serviceBytes, type UserService, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceUsage, serviceDate, serviceResetState } from "$lib/webapp/independentServices";
  let { service, at }: { service: UserService; at: ServiceTranslate } = $props();
  const usage = $derived(serviceUsage(service));
  const reset = $derived(serviceResetState(service));
</script>

<div class="quota">
  <h4>{service.name}</h4>
  <AdminEntityLink kind="code" label={`…${service.id.slice(-8)}`} title={service.id} />
  <AdminBadge variant={serviceDisplayStatus(service) === "active" ? "success" : "muted"}
    >{at(`services_status_${serviceDisplayStatus(service)}`)}</AdminBadge
  >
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
          >{usage.percent === null ? at("console_unknown") : serviceBytes(service.used_bytes)} / {serviceBytes(
            service.quota_bytes
          )}</strong
        >
      </div>
      <div>
        <span>{at("services_remaining")}</span><strong
          >{usage.remaining === null
            ? at("console_unknown")
            : serviceBytes(usage.remaining)}</strong
        >
      </div>
      {#if usage.percent !== null}<progress
          value={usage.percent}
          class:unconfirmed={Boolean(service.usage_error)}
          max="100"
          aria-label={at("services_used")}
        ></progress>{:else}<p>
          {at(service.usage_error ? "services_usage_unconfirmed" : "services_usage_missing")}
        </p>{/if}
    </div>
  </div>
  <p>{at("console_visual_cycle")}: {at(`services_${service.traffic_rule}`)}</p>
  {#if service.last_usage_sync_at}<p>
      {at("services_last_sync")}: {serviceDate(service.last_usage_sync_at)}
    </p>{/if}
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
  {#if service.usage_error && service.last_usage_sync_at}<p role="status">
      {at("services_usage_stale")}
    </p>{/if}
</div>

<style>
  .quota {
    display: grid;
    gap: 12px;
    min-width: 0;
    padding: 20px;
    border: 1px solid var(--admin-border);
    border-radius: 14px;
    background: var(--admin-surface);
  }
  h4,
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
    gap: 8px;
  }
  .quota-amounts span {
    flex: 0 0 auto;
  }
  .quota-amounts strong {
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    text-align: end;
    overflow-wrap: anywhere;
  }
  .quota-amounts progress {
    width: 100%;
    height: 6px;
    accent-color: var(--accent);
  }
  .quota-amounts progress.unconfirmed {
    accent-color: var(--admin-muted);
  }
</style>
