<script lang="ts">
  import type { ConsoleNodesPage, ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { nodeControlStatus } from "../nodes/nodeSystemMetrics";

  let {
    nodes,
    stale,
    at,
  }: {
    nodes: ConsoleNodesPage | null;
    stale: boolean;
    at: ConsoleNodesTranslate;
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

<strong class="overview-signals">
  {at("console_ops_online_sample")}
  {hasInventory && nodes
    ? `${unknownStatus ? at("console_unknown") : statuses.filter((s) => s === "online").length} / ${nodes.nodes.length}`
    : at("console_unknown")}
</strong>

<style>
  .overview-signals {
    color: var(--admin-text);
    margin-inline-end: 10px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
</style>
