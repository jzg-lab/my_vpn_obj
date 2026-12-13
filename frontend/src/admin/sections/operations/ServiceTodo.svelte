<script lang="ts">
  import { AdminBadge, AdminButton } from "$components/patterns/admin";
  import { customerLabel } from "$lib/admin/consoleServices";
  import { consoleServiceErrorKey, consoleServiceLabel } from "$lib/admin/consoleServiceOperations";
  import { serviceDate } from "$lib/webapp/independentServices";
  import type { GlobalOperation } from "$lib/admin/consoleGlobalOperations";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  let {
    operation,
    at,
    onopen,
  }: { operation: GlobalOperation; at: ServiceTranslate; onopen: () => void } = $props();
  const kind = $derived(consoleServiceLabel("kind", operation.kind));
  const phase = $derived(consoleServiceLabel("phase", operation.phase));
  const observed = $derived(operation.attempted_at ?? operation.created_at);
</script>

<article class="service-todo">
  <div>
    <div class="subject">
      <strong
        >{customerLabel(operation.customer) || operation.customer.user_id || at("console_unknown")} ·
        {operation.service_name}</strong
      >
      <span>
        {operation.kind === "renew" && operation.status !== "succeeded"
          ? at("console_renew_check")
          : at(kind === "console_unknown" ? phase : kind)}
        <AdminBadge
          wrap
          variant={operation.status === "succeeded"
            ? "success"
            : operation.status === "failed"
              ? "danger"
              : "warning"}>{at(consoleServiceLabel("operation", operation.status))}</AdminBadge
        >
      </span>
    </div>
    {#if operation.status !== "succeeded"}<p>
        {at(
          operation.error_code
            ? consoleServiceErrorKey(operation.error_code)
            : "console_ops_next_inspect_operation_results"
        )}
      </p>{/if}
    <small
      >{at("console_ops_attempt_count")} · {operation.attempt_count ?? at("console_unknown")} · {at(
        operation.attempted_at ? "console_ops_attempted_at" : "services_recorded_at"
      )}
      {serviceDate(observed)}</small
    >
  </div>
  <AdminButton size="sm" onclick={onopen}>{at("console_global_open_service")}</AdminButton>
</article>

<style>
  .service-todo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-block: 12px;
    border-bottom: 1px solid var(--admin-border);
  }
  .subject {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 14px;
  }
  .subject span {
    font-size: 13px;
    color: var(--admin-muted);
  }
  .service-todo > div {
    min-width: 0;
    flex: 1 1 14rem;
    overflow-wrap: anywhere;
  }
  .service-todo p {
    margin: 6px 0;
    font-size: 14px;
    line-height: 1.5;
  }
  small {
    font-size: 12px;
    color: var(--admin-muted);
  }
</style>
