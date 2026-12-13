<script lang="ts">
  import type { GroupPlans } from "$lib/admin/groupPlans";
  import NodeGroupPlans from "./NodeGroupPlans.svelte";
  import Relationships from "../Relationships.svelte";
  import { adminNodeName } from "$lib/admin/nodeLabels";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { onMount, tick } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEntityLink,
    AdminPagination,
  } from "$components/patterns/admin/index.js";
  import { Pencil } from "$components/ui/icons.js";
  import { nodeRelatedUrl } from "$lib/admin/consoleNodesNavigation";
  import { resourcesRouteUrl } from "$lib/admin/consoleResources";
  import { nodeControlStatus } from "./nodeSystemMetrics";
  import { serviceDate } from "$lib/webapp/independentServices";
  import type { ConsoleNodeDetail, ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import {
    consoleNodeCountryLabel,
    type ConsoleNodeMetadata,
  } from "$lib/admin/consoleNodeMetadata";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import ConsoleNodeSources from "./ConsoleNodeSources.svelte";
  import ConsoleNodeTable from "./ConsoleNodeTable.svelte";
  import NodeSystemMetrics from "./NodeSystemMetrics.svelte";
  import ConsoleNodeEgressDialog from "./ConsoleNodeEgressDialog.svelte";
  import ConsoleNodeResourcePreview from "./ConsoleNodeResourcePreview.svelte";
  import ConsoleResourceDraftPreview from "./ConsoleResourceDraftPreview.svelte";
  import ConsoleNodeMetadataDialog from "./ConsoleNodeMetadataDialog.svelte";
  import type { DraftTarget } from "./resourceDraftPreview";
  let {
    plans = "loading",
    api,
    detail,
    at,
    currentUrl,
    routePrefix = "",
    page,
    loading = false,
    stale = false,
    onPageChange,
    onBack,
    onOpenUserCard,
    onMetadataSaved,
  }: {
    plans?: GroupPlans;
    api: ApiClient["api"];
    detail: ConsoleNodeDetail;
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix?: string;
    page: number;
    loading?: boolean;
    stale?: boolean;
    onPageChange: (page: number) => void;
    onBack: () => void;
    onOpenUserCard: (userId: unknown) => void;
    onMetadataSaved: (metadata: ConsoleNodeMetadata | null) => void | Promise<void>;
  } = $props();
  let heading: HTMLHeadingElement | undefined;
  let draftTarget = $state<DraftTarget | null>(null);
  let draftTrigger: HTMLElement | null = null;
  let egressTarget = $state<{ inboundId: string; name: string } | null>(null);
  let egressTrigger: HTMLElement | null = null;
  let metadataOpen = $state(false);
  let metadataTrigger: HTMLElement | null = null;
  function openDraft(target: DraftTarget, event: MouseEvent) {
    draftTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    draftTarget = target;
  }

  function openEgress(host: ConsoleNodeDetail["hosts"][number], event: MouseEvent) {
    egressTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    egressTarget = { inboundId: host.inbound_id, name: host.name ?? at("console_unknown") };
  }

  async function closeEgress() {
    egressTarget = null;
    await tick();
    egressTrigger?.focus();
  }
  async function closeDraft() {
    draftTarget = null;
    await tick();
    draftTrigger?.focus();
  }
  function openMetadata(event: MouseEvent) {
    metadataTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    metadataOpen = true;
  }
  async function closeMetadata() {
    metadataOpen = false;
    await tick();
    metadataTrigger?.focus();
  }
  async function metadataSaved(metadata: ConsoleNodeMetadata | null) {
    await onMetadataSaved(metadata);
    await closeMetadata();
  }
  onMount(() => heading?.focus());
  const controlStatus = $derived(
    stale
      ? "unknown"
      : nodeControlStatus(
          detail.node,
          detail.sources.find((source) => source.source === "nodes")
        )
  );
</script>

{#snippet related()}
  <section class="node-related-panel" aria-label={at("console_nodes_potential")}>
    <h4>{at("console_nodes_potential")}</h4>
    <p>{at("console_nodes_association_scope")}</p>
    <p>
      {at("console_nodes_service_total")}: {detail.service_total ?? at("console_unknown")} · {at(
        "console_nodes_customer_total"
      )}: {detail.customer_total ?? at("console_unknown")}
    </p>
    {#if !detail.associations_complete}<p role="status">
        {at("console_nodes_incomplete_relations")}
      </p>{/if}
    <details>
      <summary>{at("console_visual_service_list")}</summary>
      {#if detail.services.length}
        <div class="related-services">
          {#each detail.services as service (service.id)}
            <article>
              <a
                href={nodeRelatedUrl(currentUrl, { serviceId: service.id }, routePrefix).href}
                onclick={navigateConsoleLink}
                ><AdminEntityLink kind="code" label={service.name} /></a
              >
              <a
                href={nodeRelatedUrl(currentUrl, { userId: service.user_id }, routePrefix).href}
                onclick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  onOpenUserCard(service.user_id);
                }}><AdminEntityLink label={String(service.user_id)} /></a
              >
              <div>
                <AdminBadge>{at(`services_status_${service.status}`)}</AdminBadge><small
                  >{at(
                    service.currently_eligible
                      ? "console_nodes_eligible"
                      : "console_nodes_ineligible"
                  )}</small
                >
              </div>
            </article>
          {/each}
        </div>
      {:else}<p>
          {at(
            detail.associations_complete
              ? "console_nodes_no_services"
              : "console_nodes_no_known_services"
          )}
        </p>{/if}
      <AdminPagination
        {page}
        total={detail.service_total}
        pageCount={detail.service_total === null
          ? null
          : Math.ceil(detail.service_total / detail.page_size)}
        disabled={loading}
        onPageChange={detail.service_total === null ? null : onPageChange}
        onPrev={() => onPageChange(page - 1)}
        onNext={() => onPageChange(page + 1)}
        prevDisabled={page === 0}
        nextDisabled={detail.services.length < detail.page_size}
        prevLabel={at("services_previous")}
        nextLabel={at("services_next")}
        pageLabel={at("services_page")}
        ofLabel={at("services_of")}
        totalLabel={at("services_count")}
        jumpLabel={at("services_page")}
        jumpAriaLabel={at("services_go_page")}
        goLabel={at("services_go_page")}
      />
    </details>
  </section>
{/snippet}

<section class="node-detail" aria-label={at("console_nodes_detail")}>
  <div><AdminButton onclick={onBack}>{at("console_nodes_back")}</AdminButton></div>
  <header class="node-heading">
    <div>
      <h3 bind:this={heading} tabindex="-1">{adminNodeName(detail.node)}</h3>
      <AdminBadge
        variant={controlStatus === "online"
          ? "success"
          : controlStatus === "offline"
            ? "danger"
            : "muted"}>{at(`console_node_control_${controlStatus}`)}</AdminBadge
      >
      <p class="node-id">
        {at("console_observed_at")}: {detail.node.observed_at
          ? serviceDate(detail.node.observed_at)
          : at("console_unknown")}
      </p>

      {#if detail.node.display_name}<p class="node-id">
          {at("console_nodes_panel_name")}: {detail.node.name}
        </p>{/if}
    </div>
    <div class="node-heading-actions">
      <Relationships
        {api}
        {at}
        {routePrefix}
        target={{ kind: "node", id: detail.node.id }}
        disabled={loading || stale}
      />
      <AdminButton size="sm" disabled={loading || stale} onclick={openMetadata}
        ><Pencil size={16} />{at("console_nodes_metadata_edit")}</AdminButton
      >
      <ConsoleNodeResourcePreview
        {api}
        node={detail.node}
        {at}
        {currentUrl}
        {routePrefix}
        {onOpenUserCard}
        disabled={loading || stale}
      />
    </div>
  </header>
  <NodeGroupPlans groups={detail.groups} {at} {plans} {currentUrl} {routePrefix} />
  <details class="node-facts-panel">
    <summary>{at("console_nodes_identity_details")}</summary>
    <p class="node-id">{detail.node.id}</p>
    <dl class="node-facts">
      <div>
        <dt>{at("console_nodes_address")}</dt>
        <dd>{detail.node.address ?? at("console_unknown")}</dd>
      </div>
      <div>
        <dt>{at("console_nodes_country")}</dt>
        <dd>
          {consoleNodeCountryLabel(detail.node.country_code) ?? at("console_unknown")}
          <small
            >{at(
              detail.node.country_source === "manual"
                ? "console_nodes_country_manual"
                : detail.node.country_lookup_ip
                  ? "console_nodes_country_lookup_ip_scope"
                  : "console_nodes_country_address_scope"
            )}</small
          >
          {#if detail.node.country_ip}
            <small>{at("console_nodes_country_geoip", { ip: detail.node.country_ip })}</small>
          {/if}
          {#if detail.node.country_lookup_ip && !detail.node.country_ip}
            <small>{at("console_nodes_country_lookup_ip")}: {detail.node.country_lookup_ip}</small>
          {/if}
          {#if detail.node.country_looked_up_at}
            <small
              >{at("console_nodes_country_lookup_time")}: {serviceDate(
                detail.node.country_looked_up_at
              )}</small
            >
          {/if}
        </dd>
      </div>
      <div>
        <dt>{at("console_nodes_region")}</dt>
        <dd>{detail.node.region ?? at("console_unknown")}</dd>
      </div>
      <div>
        <dt>{at("console_nodes_provider")}</dt>
        <dd>{detail.node.provider ?? at("console_unknown")}</dd>
      </div>
      <div>
        <dt>{at("console_node_metrics_cpu_model")}</dt>
        <dd>{detail.node.system?.cpu_model ?? at("console_unknown")}</dd>
      </div>
    </dl>
  </details>
  <NodeSystemMetrics
    node={detail.node}
    traffic={detail.traffic}
    source={detail.sources.find((source) => source.source === "nodes")}
    {at}
    {related}
    {stale}
  />
  <section class="node-routes" aria-label={at("console_node_routes")}>
    <h4>{at("console_node_routes")}</h4>
    <p>{at("console_host_entry_help")}</p>
    {#if stale || detail.coverage !== "complete"}
      <p role="status">{at(`console_nodes_coverage_${stale ? "stale" : detail.coverage}`)}</p>
    {/if}
    <dl>
      <div>
        <dt>{at("console_nodes_groups")}</dt>
        <dd>
          {#each detail.groups as group (group.id)}
            <div class="node-route-row">
              <a
                href={resourcesRouteUrl(
                  currentUrl,
                  { kind: "group", query: "", resourceId: group.id },
                  routePrefix
                ).href}
                onclick={navigateConsoleLink}
                ><AdminEntityLink kind="code" label={group.name ?? at("console_unknown")} /></a
              >
              <AdminButton
                size="sm"
                onclick={(event) => openDraft({ kind: "group", id: group.id }, event)}
                >{at("console_draft_group_open")}</AdminButton
              >
            </div>
          {:else}{at("console_nodes_no_known_groups")}{/each}
        </dd>
      </div>
      <div>
        <dt>{at("console_nodes_hosts")}</dt>
        <dd>
          {#each detail.hosts as host (host.id)}
            <div class="node-route-row" data-node-route={host.id}>
              <a
                href={resourcesRouteUrl(
                  currentUrl,
                  { kind: "host", query: "", resourceId: host.id },
                  routePrefix
                ).href}
                onclick={navigateConsoleLink}
                ><AdminEntityLink kind="code" label={host.name ?? at("console_unknown")} /></a
              >
              <small>{at("console_line_exit_unverified")}</small>
              <AdminButton size="sm" onclick={(event) => openEgress(host, event)}
                >{at("console_egress_open")}</AdminButton
              >
              <AdminButton
                size="sm"
                onclick={(event) => openDraft({ kind: "host", id: host.id }, event)}
                >{at("console_draft_host_open")}</AdminButton
              >
            </div>
          {:else}{at("console_nodes_no_known_hosts")}{/each}
        </dd>
      </div>
    </dl>
  </section>
  <details class="node-configuration">
    <summary>{at("console_nodes_configuration")}</summary>
    <ConsoleNodeTable
      nodes={[detail.node]}
      traffic={detail.traffic ?? null}
      source={detail.sources.find((source) => source.source === "nodes")}
      {at}
      {stale}
    />
    <dl>
      <div>
        <dt>{at("console_nodes_profile")}</dt>
        <dd>{detail.node.profile_id ?? at("console_unknown")}</dd>
      </div>
      <div>
        <dt>{at("console_nodes_inbounds")}</dt>
        <dd>{detail.node.inbound_ids.join(", ") || at("console_unknown")}</dd>
      </div>
    </dl>
    <ConsoleNodeSources coverage={detail.coverage} sources={detail.sources} {at} />
  </details>
</section>

{#if draftTarget}
  {#key `${detail.node.id}:${draftTarget.kind}:${draftTarget.id}`}
    <ConsoleResourceDraftPreview
      {api}
      target={draftTarget}
      {at}
      {currentUrl}
      {routePrefix}
      {onOpenUserCard}
      onclose={closeDraft}
    />
  {/key}
{/if}
{#if egressTarget}
  <ConsoleNodeEgressDialog
    {api}
    {at}
    nodeId={detail.node.id}
    inboundId={egressTarget.inboundId}
    routeName={egressTarget.name}
    onclose={closeEgress}
  />
{/if}
{#if metadataOpen}
  <ConsoleNodeMetadataDialog
    {api}
    {at}
    node={detail.node}
    onclose={closeMetadata}
    onsaved={metadataSaved}
  />
{/if}

<style>
  .node-facts-panel dd small {
    display: block;
  }
  .related-services {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .related-services article {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 6px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--admin-border);
    min-width: 0;
  }
  .related-services a {
    color: var(--admin-text);
    text-decoration: none;
    min-width: 0;
  }
  .related-services a:hover {
    text-decoration: underline;
  }
  .related-services article > div {
    grid-column: 1 / -1;
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .related-services small,
  .node-related-panel > p {
    font-size: 12px;
    color: var(--admin-muted);
    line-height: 1.6;
  }
  .related-services :global(.admin-entity-link-id) {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .node-related-panel {
    display: grid;
    gap: 8px;
    min-width: 0;
  }

  .node-detail {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  summary {
    cursor: pointer;
    padding-block: 10px;
    font-weight: 600;
  }
  .node-routes,
  .node-route-row {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  .node-route-row {
    justify-items: start;
    margin-block: 8px 12px;
  }
  .node-route-row small {
    color: var(--admin-muted);
  }
  .node-route-row :global(.admin-entity-link-id),
  .node-route-row :global(.admin-entity-link-label) {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .node-configuration[open] {
    display: grid;
    gap: 16px;
  }
  h3,
  h4,
  p,
  dl {
    margin: 0;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  dt {
    color: var(--admin-muted);
  }
  dd {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
  }
  .node-id {
    overflow-wrap: anywhere;
    color: var(--admin-muted);
    font-size: 12px;
    margin-top: 6px;
  }
  .node-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .node-heading-actions {
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }
  .node-heading h3 {
    font-size: 24px;
  }
  .node-facts {
    padding: 16px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border);
    border-radius: 12px;
    font-size: 13px;
  }
  a {
    color: var(--accent);
    text-decoration: none;
  }
  a:hover {
    text-decoration: underline;
  }
  @media (max-width: 720px) {
    dl {
      grid-template-columns: 1fr;
    }
  }
</style>
