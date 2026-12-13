<script lang="ts">
  import { resourcesRouteUrl } from "$lib/admin/consoleResources";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { ChevronRight } from "$components/ui/icons";
  let {
    id,
    name,
    currentUrl,
    routePrefix,
    distinguish = false,
  }: {
    id: string;
    name: string | null;
    currentUrl: string;
    routePrefix: string;
    distinguish?: boolean;
  } = $props();
</script>

<a
  href={resourcesRouteUrl(currentUrl, { kind: "group", resourceId: id, query: "" }, routePrefix)
    .href}
  onclick={navigateConsoleLink}
  title={id}
>
  <span
    >{name || id}{#if name && distinguish}
      · …{id.slice(-8)}{/if}</span
  >
  <ChevronRight size={14} aria-hidden="true" />
</a>

<style>
  a {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
    min-height: 24px;
    text-decoration: none;
    color: var(--accent);
    font-weight: 600;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  a:hover {
    text-decoration: underline;
  }
  a :global(svg) {
    flex-shrink: 0;
  }
</style>
