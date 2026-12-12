<script lang="ts">
  import { onMount, onDestroy, tick } from "svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { AdminButton } from "$components/patterns/admin";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { ResourceCatalog } from "$lib/admin/consoleResources";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import {
    resourceActionKey,
    resourceErrorKey,
    resourceOperationsUrl,
    type ResourceOperation,
  } from "$lib/admin/resourceOperations";
  import { catalogAvailable } from "./resourceDraftPreview";
  import type { ResourceChange } from "./resourcePreview";
  import GroupOperationResult from "./GroupOperationResult.svelte";
  import ProtocolPublicationForm from "./ProtocolPublicationForm.svelte";
  import ResourceCreateForm from "./ResourceCreateForm.svelte";
  import ResourceOperationReview from "./ResourceOperationReview.svelte";
  import ResourceOperationStatus from "./ResourceOperationStatus.svelte";
  import ConsoleResourceCatalogStatus from "./ConsoleResourceCatalogStatus.svelte";
  import NodeDeployment from "./NodeDeployment.svelte";
  import ConsoleServiceDetail from "../services/ConsoleServiceDetail.svelte";
  let {
    api,
    at,
    kind,
    guided = false,
    routePrefix = "",
    onclose,
    onOpenUserCard,
  }: {
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    kind: "node" | "group" | "host";
    guided?: boolean;
    routePrefix?: string;
    onclose: () => void;
    onOpenUserCard: (id: unknown) => void;
  } = $props();
  let catalog = $state<ResourceCatalog | null>(null);
  let change = $state<ResourceChange | null>(null);
  let operation = $state<ResourceOperation | null>(null);
  let nodePath = $state<"new" | "installed" | null>(null);
  let serviceId = $state("");
  let busy = $state(false);
  let error = $state("");
  let active = true;
  let controller: AbortController | null = null;
  let content: HTMLDivElement | undefined;
  const currentUrl = typeof window === "undefined" ? "https://console.test/" : window.location.href;
  async function load() {
    if (busy) return;
    busy = true;
    error = "";
    controller = new AbortController();
    try {
      const result = unwrap(
        await api("/admin/console/resources/catalog", { signal: controller.signal })
      );
      if (active) catalog = result;
    } catch (failure) {
      if (active) error = resourceErrorKey(failure);
    } finally {
      if (active) busy = false;
    }
  }
  async function closeService() {
    const id = serviceId;
    serviceId = "";
    await tick();
    content
      ?.querySelector<HTMLAnchorElement>(`[data-resource-service-id="${CSS.escape(id)}"]`)
      ?.focus();
  }
  onMount(() => {
    void load();
  });
  onDestroy(() => {
    active = false;
    controller?.abort();
  });
</script>

<Dialog
  open={!serviceId}
  portal
  size="wide"
  class="admin-dialog resource-create-dialog"
  title={at(guided ? "protocol_publish" : resourceActionKey(`${kind}_create`))}
  focusKey={operation ? "result" : change ? "review" : catalog ? "draft" : "loading"}
  closeLabel={at("close")}
  {onclose}
>
  <div class="resource-create" bind:this={content}>
    {#if kind === "node"}<ol class="path-stages">
        <li>{at("console_node_stage_register")}</li>
        <li>{at("console_node_stage_manage")}</li>
        <li>{at("console_node_stage_client")}</li>
      </ol>{/if}
    {#if error}<p role="alert">{at(error)}</p>{/if}
    {#if busy}<p role="status">{at("loading")}</p>{/if}
    {#if operation && kind === "group" && operation.change.operation === "group_create"}<GroupOperationResult
        {api}
        {at}
        {operation}
        {routePrefix}
      />{:else if operation}<ResourceOperationStatus {operation} {at} /><a
        href={resourceOperationsUrl(currentUrl, routePrefix, operation.id).href}
        >{at("resource_ops_open_record")}</a
      >
    {:else}
      {#if change}<div>
          <AdminButton
            onclick={() => {
              change = null;
            }}>{at("resource_ops_edit_draft")}</AdminButton
          >
        </div>
        <ResourceOperationReview
          {api}
          {at}
          {change}
          {currentUrl}
          {routePrefix}
          {onOpenUserCard}
          onOpenService={(id) => {
            serviceId = id;
          }}
          onAccepted={(value) => {
            operation = value;
          }}
        />{/if}
      <div hidden={Boolean(change)}>
        {#if kind !== "node" || !catalog}<div>
            <AdminButton disabled={busy} onclick={load}>{at("refresh")}</AdminButton>
          </div>{/if}
        {#if catalog}
          {#if kind === "node"}
            <div class="node-path">
              <AdminButton
                aria-pressed={nodePath === "new"}
                variant={nodePath === "new" ? "primary" : "default"}
                onclick={() => (nodePath = "new")}>{at("console_node_new_server")}</AdminButton
              >
              <AdminButton
                aria-pressed={nodePath === "installed"}
                variant={nodePath === "installed" ? "primary" : "default"}
                onclick={() => (nodePath = "installed")}>{at("console_node_installed")}</AdminButton
              >
            </div>
            <details>
              <summary>{at("console_ops_chart_evidence")}</summary><ConsoleResourceCatalogStatus
                {catalog}
                {at}
              /><AdminButton disabled={busy} onclick={load}>{at("refresh")}</AdminButton>
            </details>
          {:else if kind !== "group" || !catalogAvailable(catalog)}<ConsoleResourceCatalogStatus
              compact
              {catalog}
              {at}
            />{/if}
          {#if kind === "node" && nodePath === "new" && !change}<NodeDeployment
              {api}
              {at}
              available={catalog.execution_available && catalogAvailable(catalog)}
            />{/if}
          {#if guided && catalogAvailable(catalog)}
            {#key catalog}<ProtocolPublicationForm
                {catalog}
                {at}
                onReview={(value) => {
                  change = value;
                }}
              />{/key}
          {:else if catalogAvailable(catalog) && (kind !== "node" || nodePath === "installed")}<ResourceCreateForm
              {kind}
              {catalog}
              {at}
              onReview={(value) => {
                change = value;
              }}
            />{:else if !catalogAvailable(catalog)}<p role="alert">
              {at("console_draft_unavailable")}
            </p>{/if}
        {/if}
      </div>
    {/if}
  </div>
</Dialog>
{#if serviceId}<ConsoleServiceDetail
    {api}
    {at}
    {routePrefix}
    {onOpenUserCard}
    {serviceId}
    onclose={closeService}
  />{/if}

<style>
  .path-stages {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 32px;
    padding: 12px 28px;
    color: var(--admin-muted);
    background: var(--admin-surface);
    border-radius: 10px;
  }
  .node-path :global(button) {
    flex: 1 1 12rem;
    min-height: 48px;
  }
  .node-path {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .resource-create {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  p,
  ol {
    margin: 0;
    overflow-wrap: anywhere;
  }
  a {
    color: var(--accent);
  }
  :global(.resource-create-dialog > .dialog-body-scroll) {
    padding-inline-end: 12px;
  }
  :global(
    .resource-create-dialog
      > .dialog-body-scroll
      > .scroll-area__scrollbar[data-orientation="vertical"]
  ) {
    transform: none;
  }
</style>
