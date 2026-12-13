<script lang="ts">
  import type { GroupPlans } from "$lib/admin/groupPlans";
  import type {
    ConsoleNode,
    ConsoleNodeSource,
    ConsoleNodeTraffic,
    ConsoleNodesTranslate,
  } from "$lib/admin/consoleNodesTypes";
  import ConsoleNodeCardGrid from "./ConsoleNodeCardGrid.svelte";
  import ConsoleNodeTable from "./ConsoleNodeTable.svelte";
  let {
    nodes,
    currentUrl = "",
    routePrefix = "",
    plans = "loading",
    source,
    traffic,
    pending = false,
    stale = false,
    compact = false,
    at,
    onOpenNode,
    table = $bindable(false),
  }: {
    nodes: ConsoleNode[];
    currentUrl?: string;
    routePrefix?: string;
    plans?: GroupPlans;
    source?: ConsoleNodeSource;
    traffic?: ConsoleNodeTraffic | null;
    pending?: boolean;
    stale?: boolean;
    compact?: boolean;
    at: ConsoleNodesTranslate;
    onOpenNode?: (id: string) => void;
    table?: boolean;
  } = $props();
</script>

{#if !table}<div class="inventory-content">
    <ConsoleNodeCardGrid
      {currentUrl}
      {routePrefix}
      {plans}
      {compact}
      {nodes}
      {source}
      {traffic}
      {pending}
      {stale}
      {at}
      {onOpenNode}
    />
  </div>
{:else}<div class="inventory-content">
    <ConsoleNodeTable
      {currentUrl}
      {routePrefix}
      {plans}
      {nodes}
      {source}
      {traffic}
      {pending}
      {stale}
      {at}
      {onOpenNode}
    />
  </div>{/if}

<style>
  .inventory-content {
    min-width: 0;
  }
</style>
