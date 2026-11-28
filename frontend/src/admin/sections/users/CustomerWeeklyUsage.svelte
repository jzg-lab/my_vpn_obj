<script lang="ts">
  import { AdminTrafficCard } from "$components/patterns/admin";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import type { AdminUser } from "$lib/admin/stores/usersStore";
  let {
    summary,
    maximum,
    at,
  }: {
    summary: AdminUser["independent_services"];
    maximum: number;
    at: ServiceTranslate;
  } = $props();
  const bytes = $derived(summary?.weekly_bytes);
</script>

{#if bytes != null}
  <AdminTrafficCard
    title={at("console_weekly_usage")}
    value={serviceBytes(bytes)}
    percent={maximum > 0 ? (100 * bytes) / maximum : 0}
    comparison
    label={at("console_weekly_scale")}
  />
{:else}
  <span class="admin-muted">{at("console_weekly_missing")}</span>
{/if}
