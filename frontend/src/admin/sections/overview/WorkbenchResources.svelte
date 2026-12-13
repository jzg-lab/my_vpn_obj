<script lang="ts">
  import { AdminButton } from "$components/patterns/admin/index.js";
  import { Server, Blocks, Tag, Plus, ChevronRight, Globe2 } from "$components/ui/icons.js";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  let {
    at,
    open,
  }: { at: ServiceTranslate; open: (section: string, status?: string, action?: string) => void } =
    $props();
  const entries = [
    ["nodes", Server, "console_nodes", "console_lookup_inventory"],
    ["node-resources", Blocks, "console_nodes_groups", "console_lookup_groups"],
    ["service-plans", Tag, "services_plans_title", "console_lookup_plans"],
    ["dedicated-exits", Globe2, "services_exits_title", "console_lookup_exits"],
  ] as const;
</script>

<section class="resources" aria-label={at("console_resource_setup")}>
  <h3>{at("console_resource_setup")}</h3>
  {#each entries as [section, Icon, title, hint]}
    <AdminButton class="route" variant="ghost" onclick={() => open(section)}>
      <Icon size={17} aria-hidden="true" />
      <strong>{at(title)}</strong>
      <span>{at(hint)}</span>
      <ChevronRight size={15} aria-hidden="true" />
    </AdminButton>
  {/each}
  <div class="setup">
    <AdminButton size="sm" onclick={() => open("nodes", "", "add-node")}>
      <Plus size={14} aria-hidden="true" />{at("console_node_assets_start")}
    </AdminButton>
    <AdminButton size="sm" onclick={() => open("service-plans", "", "create-plan")}>
      <Plus size={14} aria-hidden="true" />{at("services_new_plan")}
    </AdminButton>
  </div>
</section>

<style>
  h3 {
    margin: 0 0 10px;
    font-size: 16px;
  }
  .resources :global(.route) {
    display: grid;
    width: 100%;
    grid-template-columns: 20px minmax(4.5em, auto) 1fr auto;
    align-items: center;
    text-align: start;
    gap: 10px;
    height: auto;
    min-height: 45px;
    padding: 8px 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  strong {
    font-weight: 550;
    color: var(--admin-text);
  }
  span {
    font-size: 12px;
    text-align: end;
  }
  .resources :global(.route svg:first-child) {
    color: var(--info-text);
  }
  .setup {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    border-top: 1px solid var(--admin-border);
    padding-top: 14px;
    margin-top: 4px;
  }
  .setup :global(.admin-btn) {
    flex: 1;
    min-height: 34px;
    height: auto;
    white-space: normal;
    padding-block: 6px;
  }
  .setup :global(svg) {
    flex-shrink: 0;
  }
</style>
