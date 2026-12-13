<script lang="ts">
  import type { ConsoleNode, ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import type { GroupPlans } from "$lib/admin/groupPlans";
  import GroupPlanSummary from "./GroupPlanSummary.svelte";
  import GroupLink from "./GroupLink.svelte";
  let {
    groups,
    compact = false,
    at,
    currentUrl,
    routePrefix,
    plans,
  }: {
    compact?: boolean;
    groups: ConsoleNode["groups"];
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix: string;
    plans: GroupPlans;
  } = $props();
</script>

<div class="group-list" class:compact>
  {#each groups as group (group.id)}
    <div>
      <div class="group">
        <span>{at("console_nodes_groups")}</span>
        <GroupLink
          {...group}
          {currentUrl}
          {routePrefix}
          distinguish={groups.some((other) => other.id !== group.id && other.name === group.name)}
        />
      </div>
      <GroupPlanSummary {currentUrl} {routePrefix} id={group.id} {plans} {at} />
    </div>
  {:else}
    <span>{at("console_nodes_no_known_groups")}</span>
  {/each}
</div>

<style>
  .group-list {
    display: grid;
    gap: 8px;
    min-width: 0;
    color: var(--admin-muted);
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0 12px;
  }
  @container (min-width:550px) {
    .compact > div {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
      gap: 18px;
      align-items: start;
    }
    .compact .group > span,
    .compact :global(.group-plans > span:first-child) {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      height: 1px;
      overflow: hidden;
    }
  }
</style>
