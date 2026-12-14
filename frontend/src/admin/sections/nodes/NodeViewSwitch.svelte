<script lang="ts">
  import { AdminViewSwitch } from "$components/patterns/admin/index.js";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  let {
    table = $bindable(false),
    at,
    relation = false,
  }: { table?: boolean; relation?: boolean; at: ConsoleNodesTranslate } = $props();
</script>

<div class="inventory-view">
  <AdminViewSwitch
    value={table ? "table" : "cards"}
    ariaLabel={at("console_nodes_view")}
    cardsLabel={at(relation ? "console_relation_view" : "console_nodes_view_cards")}
    tableLabel={at("console_nodes_view_table")}
    onchange={(value) => (table = value === "table")}
  />
</div>
