<script lang="ts">
  import { ChevronRight } from "$components/ui/icons.js";
  import { AdminButton } from "$components/patterns/admin/index.js";
  import type { ConsoleNodesPage, ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { nodeControlStatus } from "../nodes/nodeSystemMetrics";

  let {
    nodes,
    stale,
    at,
    onNodes,
  }: {
    nodes: ConsoleNodesPage | null;
    stale: boolean;
    at: ConsoleNodesTranslate;
    onNodes: (status?: "all" | "online" | "offline" | "unknown") => void;
  } = $props();
  const hasInventory = $derived(
    Boolean(nodes && (nodes.nodes.length || nodes.coverage === "complete"))
  );
  const source = $derived(nodes?.sources.find((s) => s.source === "nodes"));
  const unknownStatus = $derived(
    stale ||
      Boolean(
        nodes?.nodes.length &&
        source?.availability !== "available" &&
        source?.availability !== "partial"
      )
  );
  const statuses = $derived(
    nodes?.nodes.map((node) => (unknownStatus ? "unknown" : nodeControlStatus(node, source))) ?? []
  );
</script>

<div class="overview-signals" role="group" aria-label={at("console_ops_signals")}>
  <div class="coverage">
    <span>{at("console_ops_online_sample")}</span>
    <strong
      >{hasInventory && nodes
        ? `${unknownStatus ? at("console_unknown") : statuses.filter((s) => s === "online").length} / ${nodes.nodes.length}`
        : at("console_unknown")}</strong
    >
  </div>
  {#each ["offline", "unknown"] as status}
    {@const count = statuses.filter((s) => s === status).length}
    <AdminButton
      variant="ghost"
      size="sm"
      aria-label={at(status === "offline" ? "console_check_offline" : "console_check_unknown")}
      onclick={() => onNodes(status === "offline" ? "offline" : "unknown")}
    >
      <span>{at(`console_nodes_status_${status}`)}</span>
      {#if hasInventory && !unknownStatus}
        <strong class:offline={status === "offline" && count > 0}>{count}</strong>
      {/if}
      <ChevronRight size={14} aria-hidden="true" />
    </AdminButton>
  {/each}
</div>

<style>
  .overview-signals {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding: 10px 14px;
    border-radius: 9px;
    background: var(--admin-surface-2);
    margin: 14px 0;
  }
  .coverage,
  .overview-signals :global(.admin-btn) {
    display: flex;
    gap: 8px;
    align-items: center;
    color: var(--admin-muted);
    font-size: 13px;
    height: auto;
    min-height: 32px;
    padding: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .coverage {
    margin-right: auto;
    flex-wrap: wrap;
  }
  strong {
    font-size: 17px;
    font-variant-numeric: tabular-nums;
    color: var(--admin-text);
  }
  .offline {
    color: var(--danger-text);
  }
  @media (max-width: 600px) {
    .coverage {
      width: 100%;
      justify-content: space-between;
    }
    .overview-signals {
      justify-content: space-between;
    }
  }
</style>
