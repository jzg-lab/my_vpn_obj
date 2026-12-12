<script lang="ts">
  import { AdminBadge, AdminEntityLink, AdminTable } from "$components/patterns/admin/index.js";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { nodeRelatedUrl } from "$lib/admin/consoleNodesNavigation";
  import { resourcesRouteUrl } from "$lib/admin/consoleResources";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { serviceDate } from "$lib/webapp/independentServices";
  import type { ResourcePreview } from "./resourcePreview";
  import { resourceBlockerText, resourceRecoveryKey } from "./resourcePreviewMessages";
  import ConsoleResourceImpact from "./ConsoleResourceImpact.svelte";
  let {
    preview,
    at,
    currentUrl,
    routePrefix = "",
    serviceHref,
    onOpenService,
    onOpenUserCard,
  }: {
    preview: ResourcePreview;
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix?: string;
    serviceHref: (serviceId: string) => string;
    onOpenService: (serviceId: string) => void;
    onOpenUserCard: (id: unknown) => void;
  } = $props();
  const nodeFields = [
    ["is_disabled", "console_resource_disabled"],
    ["profile_id", "console_nodes_profile"],
    ["inbound_ids", "console_nodes_inbounds"],
    ["force_restart", "console_resource_force_restart"],
  ] as const;
  const fields = $derived(
    preview.change.operation === "group_inbounds" || preview.change.operation === "group_create"
      ? ([
          ["name", "console_resource_name"],
          ["inbound_ids", "console_nodes_inbounds"],
        ] as const)
      : preview.change.operation === "host_update" || preview.change.operation === "host_create"
        ? ([
            ["name", "console_resource_name"],
            ["address", "console_catalog_endpoint"],
            ["port", "console_catalog_port"],
            ["profile_id", "console_nodes_profile"],
            ["inbound_ids", "console_nodes_inbounds"],
            ["node_ids", "console_nodes_node"],
            ["group_mode", "console_draft_group_mode"],
            ["group_ids", "console_nodes_groups"],
            ["is_disabled", "console_resource_disabled"],
            ["is_hidden", "console_draft_hidden"],
          ] as const)
        : preview.change.operation === "node_create"
          ? ([
              ["name", "console_resource_name"],
              ["address", "console_nodes_address"],
              ["port", "resource_ops_management_port"],
              ...nodeFields,
            ] as const)
          : nodeFields
  );
  const customers = $derived([...new Set(preview.affected_customer_ids)]);
  const relatedHosts = $derived(preview.related_hosts ?? []);
  const serviceIds = $derived([...new Set(preview.affected_service_ids)]);
  function display(value: string | string[] | number | boolean | null | undefined) {
    if (value === null || value === undefined) return at("console_unknown");
    if (typeof value === "boolean") return at(value ? "yes" : "no");
    if (Array.isArray(value)) return value.join(", ") || at("console_resource_none");
    if (value === "EXCLUDE") return at("console_draft_exclude");
    if (value === "ALLOW_ONLY") return at("console_draft_allow_only");
    return value;
  }
  function follow(event: MouseEvent, open: () => void) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    open();
  }
</script>

<div class="resource-preview-result">
  {#if (preview.change.operation === "host_update" || preview.change.operation === "host_create") && preview.change.publication}
    {@const check = preview.change.publication}
    <strong
      >{check.protocol.toUpperCase()} · {check.transport.toUpperCase()} · {preview.proposed?.name ??
        at("console_unknown")}</strong
    >
    <p>
      {at("console_nodes_node")} · {preview.publication_node_name ?? at("console_unknown")} · …{check.node_id.slice(
        -8
      )}
    </p>
    <p>
      {at("protocol_group")} · {preview.publication_group_name ?? at("console_unknown")} · …{check.group_id.slice(
        -8
      )}
    </p>
    <p>
      {preview.proposed?.address ?? at("console_unknown")} · {check.transport.toUpperCase()}
      {preview.proposed?.port ?? at("console_unknown")}
    </p>
    {#if check.certificate_expires_at}<p>
        {at("protocol_expiry")} · {serviceDate(check.certificate_expires_at)} · {at("pub_timezone")}
      </p>
      {#if Date.parse(check.certificate_expires_at) <= Date.now()}<p role="alert">
          {at("protocol_certificate")}
        </p>
      {:else if Date.parse(check.certificate_expires_at) <= Date.now() + 7 * 86400000}<p
          role="status"
        >
          {at("protocol_renew")}
        </p>{/if}
    {/if}
    <p>{at("protocol_review")}</p>
    <p>
      {at(
        preview.change.operation === "host_create" ? "protocol_undo_create" : "protocol_undo_update"
      )}
    </p>
  {/if}
  {#if preview.permission}
    {@const perm = preview.permission}
    <p role="status" data-permission={perm.status}>
      {at("access_scope")} · <code>{perm.scope}</code> · {at(`access_${perm.status}`)}
      {#if perm.status === "missing"}{at("access_fix")}{/if}
    </p>
  {/if}
  <p>{at("console_resource_scope")}</p>
  <div role="status">
    <AdminBadge variant={preview.coverage === "complete" ? "muted" : "warning"}
      >{at(`console_nodes_coverage_${preview.coverage}`)}</AdminBadge
    >
    <p>
      {at(
        preview.remote_authorization_verified
          ? "console_resource_authorizations_verified"
          : "console_resource_authorizations_unverified"
      )}
    </p>
    {#if preview.coverage !== "complete"}<p>{at("console_nodes_incomplete_relations")}</p>{/if}
  </div>
  {#if preview.blockers.length}<div role="alert">
      <h4>{at("console_resource_blockers")}</h4>
      <ul>
        {#each preview.blockers as blocker}<li>
            {resourceBlockerText(blocker, at)}
          </li>{/each}
      </ul>
    </div>{/if}
  {#if preview.change.operation.endsWith("_delete")}
    <p role="note">
      {at(
        preview.change.operation === "node_delete"
          ? "console_resource_node_delete_hint"
          : "resource_removed_recreation"
      )}
    </p>
    <p>
      {at("resource_ops_target_id")}: {preview.current?.name ?? at("console_unknown")} ·
      {preview.current?.id ?? at("console_unknown")}
    </p>
    {#if preview.related_plan_ids?.length}<p>
        {at("services_plans_title")} · {preview.related_plan_ids.join(", ")}
      </p>{/if}
    {#if preview.related_exit_ids?.length}<p>
        {at("services_exits_title")} · {preview.related_exit_ids.join(", ")}
      </p>{/if}
    <section aria-label={at("console_resource_related_hosts")}>
      <h4>{at("console_resource_related_hosts")}: {relatedHosts.length}</h4>
      <ul>
        {#each relatedHosts as host (host.id)}<li>
            <a
              href={resourcesRouteUrl(
                currentUrl,
                { kind: "host", query: "", resourceId: host.id ?? "" },
                routePrefix
              ).href}
              onclick={navigateConsoleLink}
              ><AdminEntityLink kind="code" label={host.name} idText={host.id ?? undefined} /></a
            >
          </li>{:else}<li>{at("console_resource_no_related_hosts")}</li>{/each}
      </ul>
    </section>
  {:else}<AdminTable>
      <thead
        ><tr
          ><th>{at("console_resource_field")}</th><th>{at("console_resource_current")}</th><th
            >{at("console_resource_proposed")}</th
          ></tr
        ></thead
      >
      <tbody>
        {#each fields as [field, key]}
          {#if field !== "force_restart" || preview.change.operation === "node_restart"}
            <tr
              ><td data-label={at("console_resource_field")}>{at(key)}</td>
              <td data-label={at("console_resource_current")}
                >{display(preview.current?.[field])}</td
              >
              <td data-label={at("console_resource_proposed")}
                >{display(preview.proposed?.[field])}</td
              ></tr
            >
          {/if}
        {/each}
      </tbody>
    </AdminTable>{/if}
  <section aria-label={at("console_resource_affected_services")}>
    <h4>{at("console_resource_affected_services")}: {serviceIds.length}</h4>
    <ul>
      {#each serviceIds as serviceId}<li>
          <a
            href={serviceHref(serviceId)}
            data-resource-service-id={serviceId}
            onclick={(event) => follow(event, () => onOpenService(serviceId))}
          >
            <AdminEntityLink kind="code" label={serviceId} />
          </a>
        </li>{:else}<li>{at("console_resource_no_services")}</li>{/each}
    </ul>
  </section>
  <section aria-label={at("console_resource_affected_customers")}>
    <h4>{at("console_resource_affected_customers")}: {customers.length}</h4>
    <ul>
      {#each customers as customerId}<li>
          <a
            href={nodeRelatedUrl(currentUrl, { userId: customerId }, routePrefix).href}
            onclick={(event) => follow(event, () => onOpenUserCard(customerId))}
          >
            <AdminEntityLink label={String(customerId)} />
          </a>
        </li>{:else}<li>{at("console_resource_no_customers")}</li>{/each}
    </ul>
  </section>
  <section aria-label={at("console_resource_direct")}>
    <h4>{at("console_resource_direct")}</h4>
    <p>{at("console_resource_direct_hint")}</p>
    <ConsoleResourceImpact
      impact={preview.direct}
      {at}
      {currentUrl}
      {routePrefix}
      {serviceHref}
      {onOpenService}
      {onOpenUserCard}
    />
  </section>
  <section aria-label={at("console_resource_reload")}>
    <h4>{at("console_resource_reload")}</h4>
    <p>{at("console_resource_reload_hint")}</p>
    <ConsoleResourceImpact
      impact={preview.possible_reload}
      {at}
      {currentUrl}
      {routePrefix}
      {serviceHref}
      {onOpenService}
      {onOpenUserCard}
    />
  </section>
  <dl>
    <div>
      <dt>{at("console_resource_observed_at")}</dt>
      <dd>{serviceDate(preview.observed_at)}</dd>
    </div>
    <div>
      <dt>{at("console_resource_reviewed_version")}</dt>
      <dd>{preview.reviewed_panel_version}</dd>
    </div>
    <div>
      <dt>{at("console_resource_observed_version")}</dt>
      <dd>{preview.observed_panel_version ?? at("console_unknown")}</dd>
    </div>
    <div>
      <dt>{at("console_resource_fingerprint")}</dt>
      <dd><code>{preview.fingerprint ?? at("console_unknown")}</code></dd>
    </div>
  </dl>
  <ul class="resource-sources">
    {#each preview.sources as source (source.source)}<li>
        <strong
          >{at(
            source.source === "nodes" || source.source === "hosts"
              ? `console_nodes_source_${source.source}`
              : `console_resource_source_${source.source}`
          )}</strong
        >:
        {at(
          source.availability === "invalid"
            ? "console_resource_source_invalid"
            : `console_nodes_availability_${source.availability}`
        )}
        <span>{at("console_resource_observed_at")}: {serviceDate(source.observed_at)}</span>
      </li>{/each}
  </ul>
  <section>
    <h4>{at("console_resource_recovery")}</h4>
    <p>{at(resourceRecoveryKey(preview.recovery))}</p>
  </section>
</div>

<style>
  .resource-preview-result,
  section {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  p,
  h4,
  dl,
  ul {
    margin: 0;
  }
  dl {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  dt {
    color: var(--admin-muted);
  }
  dd {
    margin: 4px 0 0;
  }
  p,
  li,
  dd,
  td {
    overflow-wrap: anywhere;
  }
  ul {
    padding-left: 20px;
  }
  .resource-sources {
    display: grid;
    gap: 8px;
  }
  .resource-sources span {
    display: block;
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
