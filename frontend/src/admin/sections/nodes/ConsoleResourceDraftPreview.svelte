<script lang="ts">
  import { catalogNodeLabel } from "$lib/admin/nodeLabels";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { publicationChanges } from "$lib/admin/resourceRelations";
  import Dialog from "$components/ui/dialog.svelte";
  import { Checkbox, Input } from "$components/ui/index.js";
  import { AdminButton, AdminField, AdminSelect } from "$components/patterns/admin/index.js";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { nodeRelatedUrl } from "$lib/admin/consoleNodesNavigation";
  import ConsoleServiceDetail from "../services/ConsoleServiceDetail.svelte";
  import GroupOperationResult from "./GroupOperationResult.svelte";
  import type { ResourceOperation } from "$lib/admin/resourceOperations";
  import { resourceBlockerText } from "./resourcePreviewMessages";
  import GroupEntries from "./GroupEntries.svelte";
  import ConsoleResourcePreviewResult from "./ConsoleResourcePreviewResult.svelte";
  import { canReviewPreview } from "./resourcePreview";
  import ConsoleResourceCatalogStatus from "./ConsoleResourceCatalogStatus.svelte";
  import ResourceOperationSubmit from "./ResourceOperationSubmit.svelte";
  import {
    catalogAvailable,
    createResourceDraftPreview,
    validDraft,
    type DraftTarget,
    type ResourceCatalog,
  } from "./resourceDraftPreview";
  let {
    api,
    target,
    initialCatalog,
    at,
    currentUrl,
    routePrefix = "",
    onOpenUserCard,
    onclose,
  }: {
    api: ApiClient["api"];
    target: DraftTarget;
    initialCatalog?: ResourceCatalog;
    at: ConsoleNodesTranslate;
    currentUrl: string;
    routePrefix?: string;
    onOpenUserCard: (id: unknown) => void;
    onclose: (submitted?: boolean) => void;
  } = $props();
  const draft = untrack(() => createResourceDraftPreview(api, target, initialCatalog));
  let operation = $state<ResourceOperation | null>(null);
  let evidenceOpen = $state(false);
  let serviceId = $state("");
  let content: HTMLDivElement | undefined;
  const catalog = $derived($draft.catalog);
  const change = $derived($draft.change);
  const host = $derived(change?.operation === "host_update" ? change.patch : null);
  const editable = $derived(catalogAvailable(catalog) && Boolean(change));
  const reviewable = $derived(
    editable &&
      !$draft.busy &&
      validDraft(catalog, change) &&
      $draft.validation !== "incomplete" &&
      $draft.validation !== "failed" &&
      canReviewPreview($draft.preview)
  );
  const resource = $derived(
    (target.kind === "group" ? catalog?.groups : catalog?.hosts)?.find(
      (item) => item.id === target.id
    )
  );
  const inbounds = $derived(
    catalog?.profiles.find((profile) => profile.id === host?.profile_id)?.inbounds ?? []
  );
  const unavailableReason = $derived.by(() => {
    if (!catalogAvailable(catalog) || change || target.kind !== "host") return null;
    return resource
      ? "console_draft_host_target_incomplete"
      : "console_draft_host_target_not_found";
  });
  function toggle(ids: string[], id: string, checked: boolean) {
    return checked ? [...new Set([...ids, id])].sort() : ids.filter((value) => value !== id);
  }
  function hostPatch(patch: Partial<NonNullable<typeof host>>) {
    if (change?.operation === "host_update")
      draft.setChange({ ...change, patch: { ...change.patch, ...patch } });
  }
  function serviceHref(id: string) {
    return nodeRelatedUrl(currentUrl, { serviceId: id }, routePrefix).href;
  }
  async function closeService() {
    const id = serviceId;
    serviceId = "";
    await tick();
    content
      ?.querySelector<HTMLAnchorElement>(`[data-resource-service-id="${CSS.escape(id)}"]`)
      ?.focus();
  }
  onMount(() => {
    if (initialCatalog) void draft.load();
    else
      void draft.loadCatalog().then(() => {
        if (target.remove) void draft.load();
      });
  });
  onDestroy(() => draft.destroy());
</script>

<Dialog
  open={!serviceId}
  portal
  size="wide"
  focusKey={operation ? "result" : "draft"}
  class="admin-dialog resource-draft-dialog"
  title={at(
    target.remove
      ? `resource_ops_action_${target.kind}_delete`
      : target.kind === "group"
        ? "console_draft_group_open"
        : "console_draft_title"
  )}
  description={target.kind === "group" ? undefined : at("resource_ops_review_scope")}
  closeLabel={at("close")}
  onclose={() => onclose(Boolean(operation))}
>
  <div bind:this={content} class="resource-draft" aria-busy={Boolean($draft.busy)}>
    {#if operation}
      <GroupOperationResult {api} {at} {operation} {routePrefix} />
    {:else}
      <p>
        {$draft.preview?.current?.name ??
          resource?.name ??
          at("console_unknown")}{#if target.kind !== "group"}
          · {target.id}{/if}
      </p>
      {#snippet reloadCatalog()}<div>
          <AdminButton
            disabled={Boolean($draft.busy)}
            onclick={async () => {
              await draft.loadCatalog();
              if (target.remove) await draft.load();
            }}>{at("console_draft_reload")}</AdminButton
          >
        </div>{/snippet}
      {#if (target.kind === "host" && !target.remove) || $draft.failed || (!editable && !$draft.busy)}
        {@render reloadCatalog()}
      {/if}
      {#if $draft.busy}<p role="status">{at("loading")}</p>{/if}
      {#if $draft.failed}<p role="alert">
          {at(
            $draft.validation === "failed"
              ? "console_resource_revalidate_failed"
              : "services_request_failed"
          )}
        </p>{/if}
      {#if catalog && (!target.remove || !editable)}
        {#if target.kind === "group" && editable}
          <details>
            <summary
              >{at(target.remove ? "group_delete_details" : "console_ops_chart_evidence")}</summary
            ><ConsoleResourceCatalogStatus {catalog} {at} />{@render reloadCatalog()}
          </details>
        {:else}<ConsoleResourceCatalogStatus {catalog} {at} compact />{/if}
        {#if !editable}<p role="alert">
            {at(unavailableReason ?? "console_draft_unavailable")}
          </p>{/if}
      {/if}
      {#if editable && catalog && change}
        {#if change.operation === "group_inbounds"}
          <p>{at("console_group_edit_help")}</p>
          <AdminField label={at("console_group_name")}>
            <Input
              value={change.name ?? resource?.name ?? ""}
              readonly={resource?.name === "Default-Squad"}
              minlength={2}
              maxlength={30}
              pattern={"[A-Za-z0-9_\\s\\-]+"}
              aria-label={at("console_group_name")}
              oninput={(event) => {
                if (change.operation === "group_inbounds")
                  draft.setChange({ ...change, name: event.currentTarget.value });
              }}
            />
          </AdminField>
          <GroupEntries
            {catalog}
            {at}
            selected={change.inbound_ids}
            onchange={(inbound_ids) => {
              if (change.operation === "group_inbounds")
                draft.setChange({ ...change, inbound_ids });
            }}
          />
          {#if !change.inbound_ids.length}<p role="status">
              {at("console_draft_empty_inbounds")}
            </p>{/if}
        {:else if host}
          <AdminField
            hint={at("console_host_public_name_hint")}
            label={at("console_resource_name")}
          >
            <Input
              value={host.name}
              maxlength={100}
              aria-label={at("console_resource_name")}
              oninput={(event) => hostPatch({ name: event.currentTarget.value })}
            />
          </AdminField>
          <p>{at("publish_naming")}</p>
          {#if catalog.hosts.some((item) => item.id !== target.id && item.name === host.name.trim())}
            <p role="alert">{at("publish_duplicate")}</p>
          {/if}
          <AdminField label={at("console_catalog_endpoint")}
            ><Input
              value={host.address ?? resource?.address ?? ""}
              maxlength={253}
              aria-label={at("console_catalog_endpoint")}
              oninput={(event) => hostPatch({ address: event.currentTarget.value })}
            /></AdminField
          >
          <AdminField label={at("console_catalog_port")}
            ><Input
              value={String(host.port ?? resource?.port ?? "")}
              inputmode="numeric"
              maxlength={5}
              aria-label={at("console_catalog_port")}
              oninput={(event) =>
                hostPatch({
                  port: /^\d+$/.test(event.currentTarget.value)
                    ? Number(event.currentTarget.value)
                    : NaN,
                })}
            /></AdminField
          >
          <AdminField label={at("console_nodes_profile")}
            ><AdminSelect
              wrapLabels
              value={host.profile_id}
              ariaLabel={at("console_nodes_profile")}
              items={catalog.profiles.map((profile) => ({
                value: profile.id,
                label: `${profile.name} · ${profile.id}`,
              }))}
              onValueChange={(profile_id) => hostPatch({ profile_id, inbound_id: "" })}
            /></AdminField
          >
          <AdminField label={at("console_nodes_inbounds")}
            ><AdminSelect
              wrapLabels
              value={host.inbound_id}
              ariaLabel={at("console_nodes_inbounds")}
              placeholder={at("console_draft_choose_inbound")}
              items={inbounds.map((inbound) => ({
                value: inbound.id,
                label: `${inbound.tag} · ${inbound.id}`,
              }))}
              onValueChange={(inbound_id) => hostPatch({ inbound_id })}
            /></AdminField
          >
          <fieldset>
            <legend>{at("console_nodes_node")}</legend>
            {#each catalog.nodes as node (node.id)}<label
                ><Checkbox
                  checked={node.id !== null && host.node_ids.includes(node.id)}
                  disabled={!node.id}
                  ariaLabel={`${catalogNodeLabel(catalog, node).title} · ${node.id}`}
                  onCheckedChange={(checked) => {
                    if (host && node.id)
                      hostPatch({ node_ids: toggle(host.node_ids, node.id, checked) });
                  }}
                />
                <span
                  >{catalogNodeLabel(catalog, node).title} · {catalogNodeLabel(catalog, node)
                    .address ?? node.id}</span
                ></label
              >{/each}
          </fieldset>
          <AdminField label={at("console_draft_group_mode")}
            ><AdminSelect
              wrapLabels
              value={host.group_mode}
              ariaLabel={at("console_draft_group_mode")}
              items={[
                { value: "EXCLUDE", label: at("console_draft_exclude") },
                { value: "ALLOW_ONLY", label: at("console_draft_allow_only") },
              ]}
              onValueChange={(value) => {
                if (value === "EXCLUDE" || value === "ALLOW_ONLY") hostPatch({ group_mode: value });
              }}
            /></AdminField
          >
          <fieldset>
            <legend>{at("console_nodes_groups")}</legend>
            {#each catalog.groups as group (group.id)}<label
                ><Checkbox
                  checked={group.id !== null && host.group_ids.includes(group.id)}
                  disabled={!group.id}
                  ariaLabel={`${group.name} · ${group.id}`}
                  onCheckedChange={(checked) => {
                    if (host && group.id)
                      hostPatch({ group_ids: toggle(host.group_ids, group.id, checked) });
                  }}
                />
                <span>{group.name} · {group.id}</span></label
              >{/each}
          </fieldset>
          <label
            ><Checkbox
              checked={host.is_disabled}
              ariaLabel={at("console_resource_disabled")}
              onCheckedChange={(is_disabled) => hostPatch({ is_disabled })}
            /><span>{at("console_resource_disabled")}</span></label
          >
          <label
            ><Checkbox
              checked={host.is_hidden}
              ariaLabel={at("console_draft_hidden")}
              onCheckedChange={(is_hidden) => hostPatch({ is_hidden })}
            /><span>{at("console_draft_hidden")}</span></label
          >
        {/if}
        {#if !validDraft(catalog, change)}<p role="alert">{at("console_draft_invalid")}</p>{/if}
        {#if !target.remove || ($draft.preview && !reviewable)}<div>
            <AdminButton
              disabled={Boolean($draft.busy) || !validDraft(catalog, change)}
              onclick={() => draft.load()}
              >{at(
                target.kind === "group"
                  ? target.remove
                    ? "refresh"
                    : "save"
                  : "console_resource_preview"
              )}</AdminButton
            >
          </div>{/if}
      {/if}
      {#if $draft.validation && $draft.validation !== "failed"}<p role="status">
          {at(`console_resource_revalidate_${$draft.validation}`)}
        </p>{/if}
      {#if $draft.preview}
        {@const result = $draft.preview}
        {#if catalog && result.proposed?.kind === "host" && result.coverage === "complete"}
          {@const changes = publicationChanges(catalog, result.proposed)}
          {#if changes.length}
            <strong>{at("publish_total")}</strong>
            {#each changes as item (item.id)}
              <p data-publication={item.id}>{item.name} · {item.before} → {item.after}</p>
            {/each}
            <p>{at("publish_hint")}</p>
          {/if}
        {/if}
        {#snippet evidence()}
          <ConsoleResourcePreviewResult
            preview={result}
            {at}
            {currentUrl}
            {routePrefix}
            {serviceHref}
            onOpenService={(id) => {
              serviceId = id;
            }}
            {onOpenUserCard}
          />
        {/snippet}
        {#if target.kind === "group"}
          {#if target.remove && result.group_member_count != null && result.group_member_count > 0}
            <p>{at("group_delete_members_notice", { count: result.group_member_count })}</p>
          {:else if target.remove && (result.direct.service_total || result.related_plan_ids?.length)}
            <p>{at("group_delete_detach_notice")}</p>
          {/if}
          {#if target.remove && result.related_exit_ids?.length}<p>
              {at("group_delete_exit_notice", { count: result.related_exit_ids.length })}
            </p>{/if}
          {#if target.remove && $draft.preview.current?.inbound_ids.length}<p>
              {at("group_delete_restart_notice")}
            </p>{/if}
          {#each $draft.preview.blockers as code}<p role="alert">
              {resourceBlockerText(code, at)}
            </p>{/each}
          <details bind:open={evidenceOpen} data-resource-evidence>
            <summary
              >{at(target.remove ? "group_delete_details" : "console_ops_chart_evidence")}</summary
            >{#if evidenceOpen}{@render evidence()}{/if}
            <AdminButton disabled={!reviewable} onclick={() => draft.revalidate()}
              >{at("console_resource_revalidate")}</AdminButton
            >
          </details>
        {:else}
          {@render evidence()}
          <label
            ><Checkbox
              checked={$draft.confirmed}
              disabled={!reviewable}
              onCheckedChange={(value) => draft.confirm(value)}
              ariaLabel={at("console_resource_confirm")}
            />
            <span>{at("console_resource_confirm")}</span></label
          >
          <div>
            <AdminButton disabled={!reviewable} onclick={() => draft.revalidate()}
              >{at("console_resource_revalidate")}</AdminButton
            >
          </div>
        {/if}
        <ResourceOperationSubmit
          {api}
          {at}
          {routePrefix}
          preview={$draft.preview}
          confirmed={reviewable && (target.kind === "group" || $draft.confirmed)}
          onAccepted={(op) => {
            if (
              target.kind === "group" &&
              op.change.operation === change?.operation &&
              op.target_id === target.id
            )
              operation = op;
          }}
          onRefresh={() => draft.load()}
        />
      {/if}
    {/if}
  </div>
</Dialog>
{#if serviceId}<ConsoleServiceDetail
    {api}
    {at}
    {serviceId}
    {routePrefix}
    {onOpenUserCard}
    onclose={closeService}
  />{/if}

<style>
  .resource-draft,
  fieldset {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  fieldset {
    margin: 0;
    padding: 12px;
    border: 1px solid var(--admin-border);
  }
  legend,
  p,
  span {
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
  }
  label {
    display: flex;
    align-items: start;
    gap: 10px;
    min-width: 0;
  }
  :global(.resource-draft-dialog > .dialog-body-scroll) {
    padding-inline-end: 12px;
  }
  :global(
    .resource-draft-dialog
      > .dialog-body-scroll
      > .scroll-area__scrollbar[data-orientation="vertical"]
  ) {
    transform: none;
  }
</style>
