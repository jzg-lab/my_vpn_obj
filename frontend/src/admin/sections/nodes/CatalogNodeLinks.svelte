<script lang="ts">
  import { catalogNodeLabel } from "$lib/admin/nodeLabels";
  import { nodesRouteUrl, readNodesRoute } from "$lib/admin/consoleNodesNavigation";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import type { ResourceCatalog, CatalogResource } from "$lib/admin/consoleResources";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";

  let {
    catalog,
    nodes,
    complete,
    at,
    currentUrl,
    routePrefix,
  }: {
    catalog: ResourceCatalog;
    nodes: CatalogResource[];
    complete: boolean;
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix: string;
  } = $props();
  const route = $derived(readNodesRoute(new URL(currentUrl).search));
  function href(id: string) {
    const url = nodesRouteUrl(currentUrl, { ...route, nodeId: id, relatedPage: 0 }, routePrefix);
    url.searchParams.delete("nodes_view");
    url.searchParams.delete("resource_id");
    return url.href;
  }
</script>

{#snippet link(node: CatalogResource)}
  <a href={href(node.id)} title={node.id} onclick={navigateConsoleLink}
    >{catalogNodeLabel(catalog, node).title}</a
  >
{/snippet}
<div class="node-names">
  {#each nodes.slice(0, 3) as node (node.id)}
    {@render link(node)}
  {:else}
    {at(complete ? "console_rel_no_nodes" : "console_rel_unknown_nodes")}
  {/each}
  {#if nodes.length > 3}
    <details>
      <summary>{at("console_rel_known_nodes")} · {nodes.length}</summary>
      <div class="node-names">
        {#each nodes.slice(3) as node (node.id)}{@render link(node)}{/each}
      </div>
    </details>
  {/if}
</div>

<style>
  .node-names {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    font-size: 13px;
    line-height: 24px;
    color: var(--admin-muted);
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
  }
  a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a:hover {
    color: var(--accent);
  }
</style>
