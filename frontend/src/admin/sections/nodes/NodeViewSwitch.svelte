<script lang="ts">
  import { AdminButton } from "$components/patterns/admin/index.js";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  let {
    table = $bindable(false),
    at,
    relation = false,
  }: { table?: boolean; relation?: boolean; at: ConsoleNodesTranslate } = $props();
</script>

<div class="inventory-view" role="group" aria-label={at("console_nodes_view")}>
  <AdminButton size="sm" aria-pressed={!table} onclick={() => (table = false)}
    >{at(relation ? "console_relation_view" : "console_nodes_view_cards")}</AdminButton
  >
  <AdminButton size="sm" aria-pressed={table} onclick={() => (table = true)}
    >{at("console_nodes_view_table")}</AdminButton
  >
</div>

<style>
  .inventory-view {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .inventory-view :global(button[aria-pressed="true"]) {
    border-color: color-mix(in srgb, var(--accent) 32%, var(--admin-border));
    color: var(--accent-readable, var(--accent));
    background: color-mix(in srgb, var(--accent) 8%, var(--admin-surface));
  }
</style>
