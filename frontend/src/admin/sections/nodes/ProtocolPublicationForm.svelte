<script lang="ts">
  import { AdminBadge, AdminButton, AdminField, AdminSelect } from "$components/patterns/admin";
  import { Input, Checkbox, DateInput } from "$components/ui";
  import { catalogNodeLabel } from "$lib/admin/nodeLabels";
  import { protocolDraft, protocolName, type ProtocolOption } from "$lib/admin/protocolPublication";
  import type { ResourceCatalog } from "$lib/admin/consoleResources";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import type { ResourceChange } from "./resourcePreview";
  let {
    catalog,
    at,
    onReview,
  }: {
    catalog: ResourceCatalog;
    at: ConsoleNodesTranslate;
    onReview: (change: ResourceChange) => void;
  } = $props();
  let choice = $state("");
  let groupId = $state("");
  let hostId = $state("");
  let region = $state("");
  let address = $state("");
  let port = $state("");
  let expires = $state("");
  let confirmed = $state(false);
  const options = $derived(catalog.protocol_options ?? []);
  const selected = $derived(options.find((row) => row.option_digest === choice));
  const current = $derived(catalog.hosts.find((host) => host.id === hostId));
  const input = $derived({ groupId, hostId, region, address, port, expires, confirmed });
  const draft = $derived(selected && protocolDraft(catalog, selected, input));
  function label(option: ProtocolOption) {
    const node = catalog.nodes.find((n) => n.id === option.node_id);
    const inbound = catalog.profiles
      .find((p) => p.id === option.profile_id)
      ?.inbounds.find((i) => i.id === option.inbound_id);
    return [
      protocolName(option),
      node ? catalogNodeLabel(catalog, node).title : at("console_unknown"),
      inbound?.tag,
      "…" + option.inbound_id.slice(-8),
    ].join(" · ");
  }
  function choose(value: string) {
    choice = value;
    const row = options.find((o) => o.option_digest === value);
    hostId = row?.host_ids.length === 1 ? row.host_ids[0] : "";
    groupId = row?.group_ids.length === 1 ? row.group_ids[0] : "";
    region = address = port = expires = "";
    confirmed = false;
  }
</script>

<form
  class="protocol-publication"
  onsubmit={(event) => {
    event.preventDefault();
    if (!selected) return;
    const result = protocolDraft(catalog, selected, input);
    if (result.change) onReview(result.change);
  }}
>
  <p>{at("protocol_intro")}</p>
  {#if !options.length}<p role="status">{at("protocol_none")}</p>
  {:else}
    <AdminField label={at("protocol_entry")}
      ><AdminSelect
        wrapLabels
        value={choice}
        ariaLabel={at("protocol_entry")}
        items={options.map((item) => ({ value: item.option_digest, label: label(item) }))}
        placeholder={at("console_draft_choose_inbound")}
        onValueChange={choose}
      /></AdminField
    >
    {#if selected && draft}
      {@const existing = selected.host_ids.length > 0}
      {@const permission = catalog.permissions?.find(
        (p) => p.operation === (existing ? "host_update" : "host_create")
      )}
      {@const profile = catalog.profiles.find((p) => p.id === selected.profile_id)}
      <div class="facts">
        <AdminBadge wrap variant="muted"
          >{protocolName(selected)} · {selected.transport.toUpperCase()} · {selected.security.toUpperCase()}</AdminBadge
        >
        <span>{at("console_nodes_profile")} · {profile?.name ?? at("console_unknown")}</span>
        <span
          >{at("console_nodes_node")} · {selected.node_version ?? at("console_unknown")} · Xray {selected.core_version ??
            at("console_unknown")}</span
        >
      </div>
      {#if selected.shared_node_ids.length}
        <p>{at("protocol_shared", { count: selected.shared_node_ids.length })}</p>
      {/if}
      {#if permission}<p>
          {at("access_scope")} · <code>{permission.scope}</code> · {at(
            `access_${permission.status}`
          )}
        </p>{/if}
      {#if permission?.status === "missing"}<p role="status">{at("access_fix")}</p>{/if}
      {#if selected.group_ids.length}
        <AdminField label={at("protocol_group")}>
          <AdminSelect
            wrapLabels
            value={groupId}
            ariaLabel={at("protocol_group")}
            placeholder={at("protocol_select_group")}
            items={selected.group_ids.map((id) => ({
              value: id,
              label:
                (catalog.groups.find((group) => group.id === id)?.name ?? at("console_unknown")) +
                " · …" +
                id.slice(-8),
            }))}
            onValueChange={(value) => {
              groupId = value;
              confirmed = false;
            }}
          />
        </AdminField>{/if}
      {#if existing}
        <p>{at("protocol_existing")}</p>
        <AdminField label={at("console_nodes_hosts")}>
          <AdminSelect
            wrapLabels
            value={hostId}
            ariaLabel={at("console_nodes_hosts")}
            items={selected.host_ids.map((id) => ({
              value: id,
              label:
                (catalog.hosts.find((host) => host.id === id)?.name ?? at("console_unknown")) +
                " · …" +
                id.slice(-8),
            }))}
            onValueChange={(value) => {
              hostId = value;
              expires = "";
              confirmed = false;
            }}
          />
        </AdminField>
        {#if current}<strong>{current.name} · {current.address} · {current.port}</strong>
          <p>
            {at(
              current.group_mode === "ALLOW_ONLY"
                ? "console_draft_allow_only"
                : "console_draft_exclude"
            )} · {current.group_ids
              ?.map((id) => catalog.groups.find((group) => group.id === id)?.name ?? id)
              .join(", ") || at("console_resource_none")}
          </p>
        {/if}
      {:else}
        <AdminField label={at("protocol_region")} hint={at("protocol_region_hint")}>
          <Input bind:value={region} aria-label={at("protocol_region")} maxlength={89} required />
        </AdminField>
        <strong>{protocolName(selected)} - {region.trim() || at("protocol_region")}</strong>
        <div class="endpoint">
          <AdminField label={at("console_catalog_endpoint")}
            ><Input
              bind:value={address}
              aria-label={at("console_catalog_endpoint")}
              required
              maxlength={253}
              oninput={() => (confirmed = false)}
            /></AdminField
          >
          <AdminField label={at("console_catalog_port")}
            ><Input
              bind:value={port}
              aria-label={at("console_catalog_port")}
              required
              pattern="[0-9]+"
              inputmode="numeric"
              maxlength={5}
              oninput={() => (confirmed = false)}
            /></AdminField
          >
        </div>
      {/if}
      {#if selected.security === "tls"}
        <AdminField label={at("protocol_expiry")} hint={at("protocol_expiry_hint")}>
          <DateInput
            withTime
            bind:value={expires}
            ariaLabel={at("protocol_expiry")}
            clearLabel={at("clear")}
            onValueChange={() => (confirmed = false)}
          />
        </AdminField>
      {/if}
      <label class="confirm"
        ><Checkbox bind:checked={confirmed} ariaLabel={at("protocol_confirm")} /><span
          >{at("protocol_confirm_transport", { transport: selected.transport.toUpperCase() })}</span
        ></label
      >
      {#each draft.issues as issue}
        {#if issue !== "protocol_confirm" && !(issue === "protocol_region_hint" && !region) && !(issue === "protocol_certificate" && !expires)}
          <p role="status" class="notice">{at(issue)}</p>
        {/if}
      {/each}
      <AdminButton type="submit" disabled={!draft.change}
        >{at("console_resource_preview")}</AdminButton
      >
    {/if}
  {/if}
</form>

<style>
  .protocol-publication {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
  }
  .facts,
  .confirm {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .facts {
    padding: 12px;
    border-radius: 12px;
    background: var(--admin-surface);
  }
  .confirm {
    align-items: flex-start;
    flex-wrap: nowrap;
    cursor: pointer;
  }
  .notice {
    font-weight: 600;
  }
  .endpoint {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(110px, 0.36fr);
    gap: 10px;
  }
  @media (max-width: 540px) {
    .endpoint {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
