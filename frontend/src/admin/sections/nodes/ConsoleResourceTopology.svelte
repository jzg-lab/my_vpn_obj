<script lang="ts">
  import { Info, Server, Blocks, Share2, Tag, ChevronRight } from "$components/ui/icons.js";
  import GroupActions from "./GroupActions.svelte";
  import { AdminBadge, AdminButton } from "$components/patterns/admin/index.js";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { catalogNodeLabel } from "$lib/admin/nodeLabels";
  import { planHref, type GroupPlans, type PlanReference } from "$lib/admin/groupPlans";
  import { nodesRouteUrl, readNodesRoute } from "$lib/admin/consoleNodesNavigation";
  import {
    resourcesRouteUrl,
    type CatalogResource,
    type ResourceCatalog,
  } from "$lib/admin/consoleResources";
  import { resourceRelations } from "$lib/admin/resourceRelations";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { serviceBytes } from "$lib/admin/servicePlans";

  let {
    catalog,
    groups,
    onOpen,
    onEditGroup,
    plans,
    currentUrl,
    routePrefix,
    at,
  }: {
    catalog: ResourceCatalog;
    groups: CatalogResource[];
    onOpen: (id: string) => void;
    onEditGroup: (id: string, remove?: boolean) => void;
    plans: GroupPlans;
    currentUrl: string;
    routePrefix: string;
    at: ConsoleNodesTranslate;
  } = $props();

  let diagram: HTMLDivElement;
  let links = $state<{ path: string; template: boolean; x: number; y: number }[]>([]);
  // Use the rendered anchors so wrapped text, changed groups and later plan reads
  // cannot leave a connection pointing at the previous row.
  function drawLinks() {
    const bounds = diagram.getBoundingClientRect();
    const group = diagram.querySelector(".group.selected")?.getBoundingClientRect();
    if (!group || bounds.width <= 820) {
      links = [];
      return;
    }
    const next: typeof links = [];
    const midY = (rect: DOMRect) => rect.top + rect.height / 2 - bounds.top;
    const gy = midY(group);
    const gx = group.right - bounds.left;
    const routes = diagram.querySelector(".routes .stack")?.getBoundingClientRect();
    for (const card of diagram.querySelectorAll(".entity-card")) {
      const rect = card.getBoundingClientRect();
      const input = !!card.closest(".nodes");
      const template = card.classList.contains("plan-card");
      const x = (input ? group : rect).left - bounds.left - 2;
      const y = input ? gy : midY(rect);
      const start = input ? rect.right - bounds.left : gx;
      const sy = input ? midY(rect) : gy;
      const bend = (start + x - 5) / 2;
      let path = `M${start} ${sy} C${bend} ${sy},${bend} ${y},${x - 4} ${y}`;
      if (template && routes) {
        // Templates reference groups directly. Pass above the route cards.
        const band = routes.top - bounds.top - 13;
        const left = gx + (routes.left - group.right) * 0.35;
        const right = x - (rect.left - routes.right) * 0.5;
        const from = group.top - bounds.top + 19;
        path = `M${gx} ${from} Q${left} ${from},${left} ${from - 9} V${band + 8} Q${left} ${band},${left + 8} ${band} H${right - 8} Q${right} ${band},${right} ${band + 8} V${y - 9} Q${right} ${y},${x - 4} ${y}`;
      }
      next.push({ path, template, x, y });
    }
    links = next;
  }
  $effect(() => {
    void row;
    void groups;
    if (!diagram || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(drawLinks);
    observer.observe(diagram);
    for (const item of diagram.querySelectorAll(".group,.entity-card,h4")) observer.observe(item);
    drawLinks();
    return () => observer.disconnect();
  });
  let chosen = $state("");
  const selected = $derived(groups.find((g) => g.id === chosen) ?? groups[0]);
  const row = $derived({
    group: selected,
    relations: resourceRelations(catalog, selected),
    plans: typeof plans === "string" ? [] : (plans.get(selected.id) ?? []),
  });
  function resourceHref(kind: "group" | "host", resourceId: string) {
    return resourcesRouteUrl(currentUrl, { kind, resourceId, query: "" }, routePrefix).href;
  }

  function nodeHref(resourceId: string) {
    const route = readNodesRoute(new URL(currentUrl).search);
    return nodesRouteUrl(currentUrl, { ...route, nodeId: resourceId, relatedPage: 0 }, routePrefix)
      .href;
  }

  function planState(plan: PlanReference) {
    return plan.enabled ? "success" : "muted";
  }
</script>

{#snippet heading(title: string, count: number | null)}
  <h4>
    {title}
    {#if count !== null}<span>{count}</span>{/if}
  </h4>
{/snippet}
<section class="resource-topology" aria-label={at("console_topology_graph")}>
  <header>
    <Blocks size={18} />
    <h3>{at("console_topology_graph")}</h3>
  </header>
  <div class="diagram" bind:this={diagram}>
    <svg class="links" aria-hidden="true" focusable="false">
      {#each links as link}
        <g class:template={link.template}>
          <path d={link.path} />
          <path class="tip" d={`M${link.x - 6} ${link.y - 3} l6 3 -6 3 Z`} />
        </g>
      {/each}
    </svg>
    <section class="flow-block nodes" aria-label={at("console_topology_nodes")}>
      {@render heading(at("console_topology_nodes"), row.relations.nodes.length)}
      <div class="stack">
        {#each row.relations.nodes as node (node.id)}
          {@const label = catalogNodeLabel(catalog, node)}
          <a class="entity-card" href={nodeHref(node.id)} onclick={navigateConsoleLink}>
            <span class="entity-title"><Server size={16} />{label.title}</span>
            <small>{label.address ?? at("console_unknown")}</small>
          </a>
        {:else}
          <p class="empty-cell">
            {at(row.relations.complete ? "console_rel_no_nodes" : "console_unknown")}
          </p>
        {/each}
      </div>
    </section>
    <section class="flow-block groups" aria-label={at("console_nodes_groups")}>
      {@render heading(at("console_nodes_groups"), groups.length)}
      <div class="stack">
        {#each groups as group (group.id)}
          <div data-resource-id={group.id} class="group" class:selected={selected.id === group.id}>
            <AdminButton
              class="group-name"
              variant="ghost"
              aria-pressed={selected.id === group.id}
              onclick={() => (chosen = group.id)}
            >
              <span
                >{group.name}{#if groups.some((other) => other.id !== group.id && other.name === group.name)}<small
                  >
                    · …{group.id.slice(-6)}</small
                  >{/if}</span
              ><ChevronRight size={15} />
            </AdminButton>
            {#if selected.id === group.id}
              <div class="group-counts">
                <span>{at("console_topology_nodes")} {row.relations.nodes.length}</span>
                <span>{at("console_topology_routes")} {row.relations.peers.length}</span>
                {#if typeof plans !== "string"}<span
                    >{at("console_group_plans")} {row.plans.length}</span
                  >{/if}
              </div>
            {/if}
            <AdminBadge
              wrap
              variant={group.is_disabled === null
                ? "muted"
                : group.is_disabled
                  ? "warning"
                  : "success"}
              >{at(
                group.is_disabled === null
                  ? "console_rel_state_unknown"
                  : group.is_disabled
                    ? "console_rel_disabled"
                    : "console_rel_enabled"
              )}</AdminBadge
            >
            <AdminButton
              class="open"
              size="sm"
              variant="ghost"
              title={at("console_catalog_detail") + " · " + group.id}
              onclick={() => onOpen(group.id)}>{at("console_catalog_detail")}</AdminButton
            >
          </div>
        {/each}
      </div>
    </section>
    <section class="flow-block routes" aria-label={at("console_topology_routes")}>
      {@render heading(at("console_topology_routes"), row.relations.peers.length)}
      <div class="stack">
        {#each row.relations.peers as host (host.id)}
          <a class="entity-card" href={resourceHref("host", host.id)} onclick={navigateConsoleLink}>
            <span class="entity-title"><Share2 size={16} />{host.name}</span>
            <small>{host.address ?? at("console_unknown")}</small>
            <span class="entity-flags">
              <AdminBadge
                variant={host.is_disabled === null
                  ? "muted"
                  : host.is_disabled
                    ? "warning"
                    : "success"}
              >
                {at(
                  host.is_disabled === null
                    ? "console_rel_state_unknown"
                    : host.is_disabled
                      ? "console_rel_disabled"
                      : "console_rel_enabled"
                )}
              </AdminBadge>
              {#if host.is_hidden}<AdminBadge>{at("console_rel_hidden")}</AdminBadge>{/if}
            </span>
          </a>
        {:else}
          <p class="empty-cell">
            {at(row.relations.complete ? "console_rel_no_peers" : "console_unknown")}
          </p>
        {/each}
      </div>
    </section>
    <section class="flow-block templates" aria-label={at("console_topology_templates")}>
      {@render heading(
        at("console_topology_templates"),
        typeof plans === "string" ? null : row.plans.length
      )}
      <div class="stack">
        {#if typeof plans === "string"}
          <p class="empty-cell">
            {at(plans === "loading" ? "loading" : "console_group_plans_unknown")}
          </p>
        {:else if row.plans.length}
          {#each row.plans as plan (plan.id)}
            <a
              class="entity-card plan-card"
              href={planHref(currentUrl, routePrefix, plan)}
              onclick={navigateConsoleLink}
            >
              <span class="entity-title"><Tag size={16} />{plan.terms.name}</span>
              <small>
                {serviceBytes(plan.terms.quota_bytes)} · {at(`services_${plan.terms.traffic_rule}`)}
              </small>
              <AdminBadge variant={planState(plan)}>
                {at(plan.enabled ? "services_enabled" : "services_disabled")}
              </AdminBadge>
            </a>
          {/each}
        {:else}
          <p class="empty-cell">{at("console_group_plans_none")}</p>
        {/if}
      </div>
    </section>
  </div>
  <footer>
    <strong>{selected.name}</strong>
    <GroupActions id={selected.id} {at} {onEditGroup} />
    {#if !row.relations.complete}<AdminBadge variant="warning" wrap
        >{at("console_rel_partial")}</AdminBadge
      >{/if}
    <p><Info size={14} />{at("console_topology_scope")}</p>
  </footer>
</section>

<style>
  .resource-topology {
    min-width: 0;
    padding: 24px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border);
    border-radius: 10px;
    box-shadow: var(--admin-card-shadow);
    container-type: inline-size;
    overflow-wrap: anywhere;
  }
  header,
  footer,
  h4,
  .entity-title,
  p {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  header {
    color: var(--accent);
    margin-bottom: 22px;
  }
  h3,
  h4,
  p {
    margin: 0;
  }
  h3 {
    font-weight: 600;
    font-size: 17px;
    color: var(--admin-text);
  }
  h4 {
    color: var(--admin-muted);
    font-size: 13px;
    justify-content: space-between;
    line-height: 1.45;
  }
  h4 span {
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }
  .diagram {
    display: grid;
    position: relative;
    column-gap: 4%;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr);
    min-width: 0;
  }
  .flow-block {
    display: grid;
    grid-template-rows: subgrid;
    grid-row: span 2;
    gap: 26px;
    min-width: 0;
  }
  .stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 12px;
    min-width: 0;
  }
  .links {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
    color: var(--accent);
  }
  .links .template {
    color: var(--info);
  }
  .links path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .links .tip {
    fill: currentColor;
    stroke-width: 0.75;
  }
  .group-counts {
    display: flex;
    gap: 6px 10px;
    flex-wrap: wrap;
    color: var(--admin-muted);
    font-size: 12px;
    line-height: 1.5;
    border-block: 1px solid var(--admin-border);
    padding-block: 8px;
    margin-block: 4px;
    flex-basis: 100%;
  }
  .entity-card,
  .empty-cell,
  .group {
    padding: 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    border-radius: 8px;
    border: 1px solid var(--admin-border);
    font-size: 13px;
    color: var(--admin-text);
    text-decoration: none;
    min-width: 0;
  }
  .group {
    gap: 6px;
    background: var(--admin-surface-2);
    padding: 12px;
  }
  .group.selected,
  .entity-card:hover {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--admin-surface);
  }
  .group :global(.group-name),
  .entity-title {
    min-width: 0;
    flex: 1 1 100%;
    justify-content: space-between;
    gap: 6px;
    font-size: 15px;
    font-weight: 600;
    text-align: left;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.45;
    color: inherit;
    padding: 0;
  }
  .group :global(.group-name) {
    min-height: 30px;
  }
  .group.selected :global(.group-name),
  .group :global(.open) {
    color: var(--accent-readable);
  }
  .group :global(.open) {
    padding: 0;
    height: auto;
    min-height: 26px;
    font-size: 12px;
  }
  .entity-title {
    flex: 0 1 auto;
    max-width: 100%;
    justify-content: flex-start;
  }
  .entity-title :global(svg),
  p :global(svg),
  .group :global(svg) {
    color: var(--accent);
    flex-shrink: 0;
  }
  .templates .entity-title :global(svg) {
    color: var(--info);
  }
  .entity-card {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    justify-items: start;
    align-items: flex-start;
    min-height: 112px;
    justify-content: center;
  }
  .entity-card small {
    max-width: 100%;
  }
  .entity-card small,
  .empty-cell,
  footer p,
  small {
    font-size: 12px;
    line-height: 1.55;
    color: var(--admin-muted);
  }
  .entity-flags {
    display: flex;
    max-width: 100%;
    min-width: 0;
    gap: 5px;
    flex-wrap: wrap;
  }
  .empty-cell {
    border-style: dashed;
    background: var(--surface-subtle);
    justify-content: center;
    min-height: 86px;
  }
  footer {
    margin-top: 26px;
    padding-top: 16px;
    gap: 12px;
    flex-wrap: wrap;
    border-top: 1px solid var(--admin-border);
    font-size: 13px;
  }
  footer p {
    margin-left: auto;
    max-width: 100%;
  }
  @container (max-width:820px) {
    .diagram {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    .links {
      display: none;
    }
    .flow-block {
      gap: 10px;
    }
    .groups {
      order: -1;
    }
  }
  @container (max-width:500px) {
    .diagram {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .flow-block,
    .stack {
      display: grid;
      grid-template-rows: auto;
      gap: 8px;
    }
    .entity-card,
    .empty-cell {
      min-height: 0;
      padding: 12px;
    }
    .group :global(.group-name) {
      min-height: 42px;
    }
    .group :global(.open) {
      min-height: 40px;
    }
    header {
      margin-bottom: 16px;
    }
  }
  @media (max-width: 720px) {
    .resource-topology {
      padding: 14px;
    }
  }
</style>
