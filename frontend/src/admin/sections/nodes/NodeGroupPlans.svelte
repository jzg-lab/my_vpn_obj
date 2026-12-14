<script lang="ts">
  import type { ConsoleNode, ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import type { GroupPlans } from "$lib/admin/groupPlans";
  import GroupPlanSummary from "./GroupPlanSummary.svelte";
  import { ArrowRight, Blocks, Tag, Server } from "$components/ui/icons.js";
  import GroupLink from "./GroupLink.svelte";
  let {
    groups,
    compact = false,
    origin = "",
    at,
    currentUrl,
    routePrefix,
    plans,
  }: {
    compact?: boolean;
    origin?: string;
    groups: ConsoleNode["groups"];
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix: string;
    plans: GroupPlans;
  } = $props();
</script>

<div class="group-list" class:compact class:path={!!origin}>
  {#each groups as group (group.id)}
    <div>
      {#if origin}<div class="origin">
          <Server size={15} aria-hidden="true" /><span>{at("console_nodes_node")}</span><strong
            >{origin}</strong
          >
        </div>
        <ArrowRight size={15} aria-hidden="true" />{/if}
      <div class="group">
        {#if origin}<Blocks size={15} aria-hidden="true" />{/if}
        <span>{at("console_nodes_groups")}</span>
        <GroupLink
          {...group}
          {currentUrl}
          {routePrefix}
          distinguish={groups.some((other) => other.id !== group.id && other.name === group.name)}
        />
      </div>
      {#if origin}<ArrowRight size={15} aria-hidden="true" />{/if}
      <div class="destination">
        {#if origin}<Tag size={15} aria-hidden="true" />{/if}<GroupPlanSummary
          {currentUrl}
          {routePrefix}
          id={group.id}
          {plans}
          {at}
        />
      </div>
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
  .path {
    container-type: inline-size;
  }
  .path > div {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 15px minmax(0, 1fr) 15px minmax(0, 1.2fr);
    gap: 5px;
    align-items: center;
    min-width: 0;
  }
  .path :global(svg) {
    color: var(--accent);
  }
  .path .destination :global(svg) {
    color: var(--info);
  }
  .path .group,
  .path .origin,
  .path .destination {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    gap: 5px;
    text-align: center;
    font-size: 12px;
    border-radius: 7px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border);
    padding: 12px 6px;
  }
  .path .destination :global(.group-plans) {
    display: grid;
    gap: 4px;
    line-height: 1.4;
    justify-content: center;
    font-size: 12px;
    max-width: 100%;
  }
  .path .group :global(a),
  .path .destination :global(a) {
    min-height: 0;
    line-height: 1.45;
  }
  .path .origin strong {
    color: var(--admin-text);
  }
  @container (max-width:335px) {
    .path > div {
      grid-template-columns: minmax(0, 1fr);
      justify-items: stretch;
    }
    .path > div > :global(svg) {
      transform: rotate(90deg);
      justify-self: center;
    }
    .path .origin,
    .path .group,
    .path .destination {
      flex-direction: row;
      flex-wrap: wrap;
      padding: 10px;
    }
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
