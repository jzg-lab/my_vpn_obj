<script lang="ts">
  import { onMount, tick } from "svelte";
  import { AdminButton } from "$components/patterns/admin";
  import { serviceChangeActions } from "$lib/admin/serviceChanges";
  import type { ServiceTranslate, UserService } from "$lib/admin/servicePlans";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import ServiceChangeDialog from "./ServiceChangeDialog.svelte";
  import ServiceDeliverDialog from "./ServiceDeliverDialog.svelte";
  import ServiceOrdersDialog from "./ServiceOrdersDialog.svelte";
  import ServiceDeleteDialog from "./ServiceDeleteDialog.svelte";
  import ServiceDiagnosticsDialog from "./ServiceDiagnosticsDialog.svelte";
  import ServiceExitReplacementDialog from "./ServiceExitReplacementDialog.svelte";
  import { canInspectReplacement } from "$lib/admin/exitReplacement";

  let {
    api,
    at,
    service,
    readonly = false,
    banned = false,
    disabled = false,
    routePrefix = "",
    dialogOpen = $bindable(false),
    onrefresh,
    ondeletion,
    preview = false,
    onOpenDetail,
    onInitialDiagnosticsClose,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    service: UserService;
    readonly?: boolean;
    banned?: boolean;
    disabled?: boolean;
    routePrefix?: string;
    dialogOpen?: boolean;
    onrefresh: () => void | Promise<void>;
    ondeletion?: (deleted: boolean) => void;
    preview?: boolean;
    onOpenDetail?: () => void;
    onInitialDiagnosticsClose?: () => void;
  } = $props();
  type Action = "history" | "change" | "deliver" | "delete" | "diagnostics" | "replacement";
  let action = $state<Action | null>(null);
  const editable = $derived(!readonly && service.user_id !== null && !service.delete_pending);
  const changes = $derived(serviceChangeActions(service));
  const blocked = $derived(disabled || dialogOpen);
  const deliverable = $derived(
    editable &&
      !banned &&
      !service.automatic_delivery &&
      service.status === "pending" &&
      service.connection_state === "pending" &&
      service.last_usage_sync_at &&
      !service.usage_error &&
      !service.sync_pending &&
      !service.replacement_order_id &&
      (service.resource_type === "shared" || service.exit_verified)
  );
  let trigger: HTMLElement | null = null;
  function open(next: Action) {
    trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    action = next;
    dialogOpen = true;
  }
  onMount(() => {
    if (onInitialDiagnosticsClose) open("diagnostics");
  });
  async function close(uncertain = false) {
    if (action === "diagnostics" && onInitialDiagnosticsClose) {
      onInitialDiagnosticsClose();
      return;
    }
    const refresh =
      uncertain === true ||
      (action !== "history" && action !== "delete" && !(preview && action === "change"));
    action = null;
    dialogOpen = false;
    // Closing an uncertain write also reloads the authoritative service state.
    if (refresh) await onrefresh();
    await tick();
    if (trigger?.isConnected) trigger.focus();
  }
</script>

<div class="service-actions">
  {#if onOpenDetail}
    <AdminButton size="sm" disabled={blocked} onclick={onOpenDetail}>
      {at(preview ? "console_view_service" : "console_service_detail")}
    </AdminButton>
  {/if}
  {#if deliverable && !preview}
    <AdminButton size="sm" variant="primary" disabled={blocked} onclick={() => open("deliver")}
      >{at("services_deliver")}</AdminButton
    >
  {/if}
  {#if editable && (preview ? !banned && changes.includes("renew") : changes.length)}
    <AdminButton
      size="sm"
      variant={deliverable && !preview ? "default" : "primary"}
      disabled={blocked}
      onclick={() => open("change")}
    >
      {at(preview ? "console_short_renew" : "services_manage")}
    </AdminButton>
  {/if}
  {#if editable && !service.replacement_order_id}
    <AdminButton size="sm" variant="dangerSoft" disabled={blocked} onclick={() => open("delete")}
      >{at("services_delete")}</AdminButton
    >
  {:else if service.delete_pending}
    <span role="status">{at("services_deleting")}</span>
  {/if}
  {#if !preview}
    <details data-service-more>
      <summary>{at("services_more")}</summary>
      <div class="secondary">
        <AdminButton size="sm" disabled={blocked} onclick={() => open("history")}
          >{at("services_view_history")}</AdminButton
        >
        <AdminButton size="sm" disabled={blocked} onclick={() => open("diagnostics")}
          >{at("console_ops_title")}</AdminButton
        >
        {#if canInspectReplacement(service)}<AdminButton
            id={`service-exit-replacement-${service.id}`}
            size="sm"
            disabled={blocked}
            onclick={() => open("replacement")}>{at("replacement_title")}</AdminButton
          >{/if}
      </div>
    </details>
  {/if}
</div>

{#if action === "replacement"}{#key service.id}<ServiceExitReplacementDialog
      {api}
      {at}
      {service}
      {routePrefix}
      readonly={!editable}
      onclose={close}
    />{/key}
{:else if action === "history"}<ServiceOrdersDialog {api} {at} {service} onclose={close} />
{:else if action === "diagnostics"}{#key service.id}<ServiceDiagnosticsDialog
      {api}
      {at}
      {service}
      readonly={readonly || service.delete_pending}
      onclose={close}
    />{/key}
{:else if action === "change"}<ServiceChangeDialog
    {api}
    {at}
    {service}
    onclose={close}
    onsaved={() => {
      void close();
      if (preview) void onrefresh();
    }}
  />
{:else if action === "deliver"}<ServiceDeliverDialog
    {api}
    {at}
    {service}
    onclose={close}
    onsaved={close}
  />
{:else if action === "delete"}
  <ServiceDeleteDialog
    {api}
    {at}
    {service}
    onclose={close}
    onsaved={(deleted) => {
      action = null;
      dialogOpen = false;
      if (ondeletion) ondeletion(deleted);
      else void onrefresh();
    }}
  />
{/if}

<style>
  .service-actions,
  .secondary {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  summary {
    cursor: pointer;
    padding: 8px 4px;
    color: var(--accent);
    font-size: 13px;
  }
  details[open] {
    flex-basis: 100%;
  }
  [role="status"] {
    color: var(--admin-muted);
    font-size: 13px;
  }
</style>
