<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { Input } from "$components/ui";
  import {
    AdminButton,
    AdminBadge,
    AdminEmptyState,
    AdminEntityLink,
    AdminSectionHeader,
  } from "$components/patterns/admin";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { withRoutePrefix } from "$lib/webapp/routes";
  import { keyFor, relationships, type LinkItem, type LinkTarget } from "$lib/admin/relationships";
  import { resourcesRouteUrl } from "$lib/admin/consoleResources";
  import { nodesRouteUrl, readNodesRoute, nodeRelatedUrl } from "$lib/admin/consoleNodesNavigation";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";

  let {
    api,
    at,
    routePrefix = "",
    target,
    disabled = false,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    routePrefix?: string;
    target?: LinkTarget;
    disabled?: boolean;
  } = $props();
  let open = $state(false);
  let loading = $state(false);
  let stack = $state<LinkTarget[]>([]);
  let model = $state.raw<ReturnType<typeof relationships> | null>(null);
  let query = $state("");
  let category = $state("");
  const categories = ["customer", "plan", "service", "group", "node", "host"];
  let controller: AbortController | undefined;
  let top = $state<HTMLElement>();
  let limit = $state(20);
  const current = $derived(stack.at(-1));
  const scope = $derived(current && model ? model.scope(current) : null);
  const matches = $derived(
    model?.items.filter(
      (i) =>
        (!category || i.kind === category) &&
        [i.name, i.detail].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase()))
    ) ?? []
  );
  async function load() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    model = null;
    loading = true;
    try {
      const [records, catalog] = await Promise.all([
        api("/admin/console/line-exits", { signal }),
        api("/admin/console/resources/catalog", { signal }),
      ]);
      if (!signal.aborted) model = relationships(unwrap(catalog), unwrap(records));
    } catch {
      if (!signal.aborted) model = null;
    } finally {
      if (!signal.aborted) loading = false;
    }
  }
  function start() {
    stack = target ? [target] : [];
    query = "";
    category = "";
    limit = 20;
    open = true;
    void load();
  }
  function close() {
    controller?.abort();
    open = false;
    model = null;
  }
  onDestroy(() => controller?.abort());
  async function go(next?: LinkTarget) {
    if (next) {
      const index = stack.findIndex((s) => keyFor(s) === keyFor(next));
      stack = index < 0 ? [...stack, next] : stack.slice(0, index + 1);
    } else stack = stack.slice(0, -1);
    limit = 20;
    await tick();
    top?.focus({ preventScroll: true });
    top?.scrollIntoView({ block: "nearest" });
  }
  function url(item: LinkTarget, exit = false) {
    const source = new URL(window.location.href);
    for (const key of [
      "line_id",
      "plans_page",
      "plans_archived",
      "focus_plan",
      "plan_id",
      "plan_archive",
      "action",
      "exit_id",
      "exit_service_id",
      "resource_id",
    ])
      source.searchParams.delete(key);
    const current = source.href;
    const { id, kind } = item;
    if (kind === "customer") return nodeRelatedUrl(current, { userId: id }, routePrefix).href;
    if (kind === "service") return nodeRelatedUrl(current, { serviceId: id }, routePrefix).href;
    if (kind === "node")
      return nodesRouteUrl(current, { ...readNodesRoute(""), nodeId: id }, routePrefix).href;
    if ((kind === "host" && !exit) || kind === "group")
      return resourcesRouteUrl(current, { kind, resourceId: id, query: "" }, routePrefix).href;
    const dest = new URL(current);
    const section = exit ? "dedicated-exits" : "service-plans";
    dest.pathname = withRoutePrefix("/admin/" + section, routePrefix);
    for (const key of [
      "user_id",
      "service_id",
      "node_id",
      "resource_id",
      "exit_service_id",
      "exit_id",
      "exits_page",
      "action",
    ])
      dest.searchParams.delete(key);
    dest.searchParams.set("section", section);
    dest.searchParams.set(exit ? "line_id" : "plan_id", id);
    if (!exit && scope?.plan?.archived) dest.searchParams.set("plan_archive", "1");
    return dest.href;
  }
  function navigate(event: MouseEvent) {
    navigateConsoleLink(event);
    if (event.defaultPrevented) close();
  }
</script>

<AdminButton
  size={target ? "sm" : "default"}
  {disabled}
  onclick={start}
  title={target ? undefined : at("links_find")}
  data-links-for={target?.kind ?? "all"}
>
  {at("links_open")}
</AdminButton>
{#snippet choice(item: LinkItem)}
  <AdminButton size="sm" onclick={() => go(item)}>{item.name}</AdminButton>
{/snippet}
{#snippet list(items: LinkItem[])}
  <div class="entities">
    {#each items.slice(0, limit) as entry (keyFor(entry))}
      {@const service = entry.kind === "service"}
      {@const showOwner = service && current?.kind !== "customer"}
      <div class="entity">
        <AdminEntityLink
          kind={entry.kind === "customer" || entry.kind === "service" ? "user" : "code"}
          label={showOwner ? entry.detail || entry.name : entry.name}
          secondary={service
            ? [showOwner && entry.name, at("links_expires", { date: entry.expires ?? "" })]
                .filter(Boolean)
                .join(" · ")
            : entry.detail}
          onclick={() => go(entry)}
        />
        {#if !current}<AdminBadge wrap>{at(`links_${entry.kind}`)}</AdminBadge>{/if}
      </div>
    {/each}
  </div>
  {#if items.length > limit}<AdminButton size="sm" onclick={() => (limit += 20)}
      >{at("links_more")}</AdminButton
    >{/if}
{/snippet}
{#if open}
  <Dialog
    open
    portal
    size="wide"
    class="admin-dialog"
    title={at("links_title")}
    closeLabel={at("close")}
    onclose={close}
  >
    <div class="links" data-relationships>
      <header tabindex="-1" bind:this={top}>
        {#if current}<AdminButton size="sm" onclick={() => go()}
            >{at(stack.length > 1 ? "links_back" : "links_all")}</AdminButton
          >{/if}
        <AdminButton size="sm" disabled={loading} onclick={load}>{at("refresh")}</AdminButton>
      </header>
      {#if loading}<p role="status">{at("loading")}</p>
      {:else if !model}<p role="alert">{at("links_failed")}</p>
      {:else}
        {#if model.partial || scope?.missingGroups}<p class="warning" role="status">
            {at("links_partial")}
          </p>{/if}
        {#if !current}
          <p>{at("links_help")}</p>
          <Input
            aria-label={at("links_search")}
            placeholder={at("links_search")}
            bind:value={query}
            oninput={() => (limit = 20)}
          />
          <div class="filters">
            {#each categories as kind}
              <AdminButton
                size="sm"
                variant={category === kind ? "primary" : "default"}
                aria-pressed={category === kind}
                onclick={() => {
                  category = category === kind ? "" : kind;
                  limit = 20;
                }}>{at(`links_${kind}`)}</AdminButton
              >
            {/each}
          </div>
          {#if matches.length}{@render list(matches)}{:else}<AdminEmptyState
              >{at("links_empty")}</AdminEmptyState
            >{/if}
        {:else if scope?.item}
          {@const item = scope.item}
          <div class="heading">
            <div>
              <small>{at(`links_${item.kind}`)}</small>
              <h3>{item.name}</h3>
              {#if item.expires}<small>{at("links_expires", { date: item.expires })}</small>{/if}
            </div>
            <a href={url(item)} onclick={navigate}>{at(`links_manage_${item.kind}`)} ↗</a>
          </div>
          {#if scope.plan}
            <p>
              {at(
                scope.plan.archived
                  ? "plans_status_archived"
                  : scope.plan.enabled
                    ? "services_enabled"
                    : "services_disabled"
              )} · {at(scope.plan.dedicated ? "links_dedicated" : "links_template")}
            </p>
          {/if}
          {#if scope.customer}<div class="row">
              <span>{at("links_customer")}</span>{@render choice(scope.customer)}
            </div>{/if}
          {#if scope.plans.length && item.kind !== "plan" && item.kind !== "customer"}
            <div class="row">
              <span>{at("links_plan")}</span>{#each scope.plans as plan}{@render choice(
                  plan
                )}{/each}
            </div>
          {/if}
          {#if scope.extra.length || scope.omitted.length}
            <div class="difference">
              {#if scope.extra.length}<p>
                  {at("links_extra", { groups: scope.extra.map((g) => g.name).join(" / ") })}
                </p>{/if}
              {#if scope.omitted.length}<p>
                  {at("links_omitted", { groups: scope.omitted.map((g) => g.name).join(" / ") })}
                </p>{/if}
            </div>
          {/if}
          {#if item.kind !== "customer" && !scope.plan?.dedicated}
            {#if scope.groups.length && item.kind !== "group"}<div class="row">
                <span>{at("links_group")}</span>{#each scope.groups as group}{@render choice(
                    group
                  )}{/each}
              </div>{/if}
            <section>
              <AdminSectionHeader
                stackOnMobile
                title={at("links_routes")}
                description={at("links_route_hint")}
              />
              {#each scope.routes as route (route.host.id)}
                <article>
                  <div>
                    <small>{at("links_host")}</small>
                    {#if item.kind === "host"}<strong>{route.host.name}</strong
                      >{:else}{@render choice(route.item)}{/if}
                    {#if !scope.network && scope.groups.length > 1}
                      <small
                        >{at("links_group")} · {route.via
                          .map((group) => group.name)
                          .join(" / ")}</small
                      >
                    {/if}
                    {#if route.host.is_disabled}<AdminBadge variant="warning"
                        >{at("console_rel_disabled")}</AdminBadge
                      >{/if}
                    {#if route.host.is_hidden}<AdminBadge>{at("console_rel_hidden")}</AdminBadge
                      >{/if}
                  </div>
                  <div>
                    <small>{at("links_node")}</small>
                    {#each route.nodes as node}
                      {#if item.kind === "node" && node.id === item.id}<span>{node.name}</span
                        >{:else}{@render choice(node)}{/if}
                    {:else}<span>{at("console_unknown")}</span>{/each}
                  </div>
                  <div>
                    <small>{at("line_exit_ip")}</small>
                    {#if route.note?.ip_address}<strong>{route.note.ip_address}</strong><small
                        >{at("links_manual")}</small
                      >{/if}
                    {#each route.dedicated as d}
                      <span>{d.ip_address}</span><small
                        >{d.group} · {at(
                          d.verified ? "services_verified" : "services_unverified"
                        )}</small
                      >
                    {/each}
                    {#if !route.note?.ip_address && !route.dedicated.length}<span
                        >{at("line_exit_missing")}</span
                      >{/if}
                    <a href={url(route.item, true)} onclick={navigate}>{at("links_exit")} ↗</a>
                  </div>
                </article>
              {:else}<p>
                  {at(model.partial || scope.missingGroups ? "console_unknown" : "links_no_routes")}
                </p>{/each}
            </section>
          {/if}
          {#if item.kind !== "service"}
            <section>
              <AdminSectionHeader
                stackOnMobile
                title={at(item.kind === "customer" ? "links_owned" : "line_exit_services")}
                description={scope.network && model.partial
                  ? at("links_partial")
                  : at("line_exit_owners", {
                      customers: scope.customers,
                      services: scope.services.length,
                    })}
              />
              {#if scope.services.length}{@render list(scope.services)}{:else}<p>
                  {at(scope.network && model.partial ? "console_unknown" : "line_exit_none")}
                </p>{/if}
            </section>
          {/if}
          <p>{at(scope.network ? "links_impact" : "links_scope")}</p>
        {:else}<p>{at("links_missing")}</p>{/if}
      {/if}
    </div>
  </Dialog>
{/if}

<style>
  .links,
  section,
  .entities {
    display: grid;
    min-width: 0;
    gap: 12px;
  }
  .links {
    gap: 18px;
    text-align: start;
    overflow-wrap: anywhere;
    font-size: 14px;
    line-height: 1.5;
  }
  header,
  .heading,
  .row,
  .entity {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    min-width: 0;
  }
  header {
    justify-content: flex-end;
  }
  header > :global(:first-child:not(:last-child)) {
    margin-right: auto;
  }
  .heading {
    border-bottom: 1px solid var(--admin-border);
    padding-bottom: 14px;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 19px;
  }
  p,
  small,
  .row > span {
    color: var(--admin-muted);
  }
  p {
    font-size: 13px;
  }
  small {
    font-size: 12px;
  }
  .warning {
    color: var(--warning);
  }
  a {
    font-size: 13px;
    text-decoration: none;
    color: var(--accent);
  }
  a:hover {
    text-decoration: underline;
  }
  .filters {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .row {
    justify-content: flex-start;
  }
  article {
    display: grid;
    grid-template-columns: 1fr 1.2fr 1fr;
    gap: 16px;
    border: 1px solid var(--admin-border);
    border-radius: 12px;
    padding: 14px;
    background: var(--admin-card-bg);
  }
  article > div {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 6px;
    min-width: 0;
  }
  .links :global(.admin-btn) {
    white-space: normal;
    max-width: 100%;
    height: auto;
    min-height: 34px;
    overflow-wrap: anywhere;
  }
  .difference {
    padding: 10px 12px;
    border-inline-start: 3px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 6%, var(--admin-surface));
  }
  .difference p {
    color: var(--admin-text);
  }
  .entity :global(.admin-entity-link) {
    flex: 1;
    min-height: 40px;
  }
  .entity :global(.admin-entity-link .admin-entity-link-secondary) {
    color: var(--admin-muted);
    font-size: 13px;
  }
  .entities {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .entity {
    padding: 10px;
    border: 1px solid var(--admin-border);
    border-radius: 10px;
    flex-wrap: nowrap;
  }
  .entity :global(.admin-entity-link-label),
  .entity :global(.admin-entity-link-secondary) {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  @media (max-width: 640px) {
    .links :global(.admin-btn) {
      min-height: 40px;
    }
    .entities,
    article {
      grid-template-columns: minmax(0, 1fr);
    }
    article > div {
      grid-template-columns: 68px minmax(0, 1fr);
      align-items: center;
    }
    article > div > :global(:not(:first-child)) {
      grid-column: 2;
    }
  }
</style>
