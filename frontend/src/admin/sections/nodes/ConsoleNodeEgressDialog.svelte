<script lang="ts">
  import { onMount } from "svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { Checkbox, Input } from "$components/ui/index.js";
  import { AdminButton, AdminField } from "$components/patterns/admin/index.js";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";

  type EgressPreview = {
    preview_token: string;
    executable: boolean;
    state: "ready" | "unavailable";
    node_uuid: string;
    inbound_uuid: string;
    expected_exit_ip: string | null;
    changes: Array<{ field: string; before: unknown; after: unknown }>;
  };
  type ProbeResult = {
    state: "verified" | "failed";
    exit_ip: string | null;
    expected_exit_ip: string | null;
    checked_at: string | null;
    failure_code: string | null;
  };
  type ApplyResult = {
    state: "applied" | "failed";
    node_uuid: string;
    inbound_uuid: string;
    applied_at: string | null;
  };

  let {
    api,
    at,
    nodeId,
    inboundId,
    routeName,
    onclose,
  }: {
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    nodeId: string;
    inboundId: string;
    routeName: string;
    onclose: () => void;
  } = $props();
  const uncheckedApi = (path: string, options?: Parameters<ApiClient["api"]>[1]) =>
    api(path as never, options as never) as Promise<Record<string, unknown>>;

  let capability = $state<"loading" | "ready" | "unavailable">("loading");
  let capabilityReason = $state("");

  let host = $state("");
  let port = $state(1080);
  let username = $state("");
  let password = $state("");
  let preview = $state<EgressPreview | null>(null);
  let probe = $state<ProbeResult | null>(null);
  let applied = $state<ApplyResult | null>(null);
  let busy = $state<"preview" | "probe" | "apply" | null>(null);
  let error = $state("");
  let confirmed = $state(false);
  const validHost = $derived(/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host));
  const validPort = $derived(Number.isInteger(port) && port >= 1 && port <= 65535);
  const canPreview = $derived(capability === "ready" && validHost && validPort && !busy);
  const canApply = $derived(
    Boolean(preview?.executable && probe?.state === "verified" && confirmed && !busy)
  );

  function unwrap<T>(value: Record<string, unknown>): T {
    if (value.ok === false)
      throw new Error(typeof value.error === "string" ? value.error : "request_failed");
    return (value.data ?? value) as T;
  }

  async function loadCapability() {
    try {
      const result = unwrap<{ state: "ready" | "unavailable"; reason_code: string }>(
        await uncheckedApi(
          `/admin/console/nodes/egress/capability?${new URLSearchParams({ node_uuid: nodeId, inbound_uuid: inboundId })}`
        )
      );
      capability = result.state === "ready" ? "ready" : "unavailable";
      capabilityReason = result.reason_code;
    } catch {
      capability = "unavailable";
      capabilityReason = "capability_unavailable";
    }
  }

  onMount(() => void loadCapability());

  function resetSensitive() {
    username = "";
    password = "";
  }

  async function readPreview() {
    if (!canPreview) return;
    busy = "preview";
    error = "";
    preview = null;
    probe = null;
    applied = null;
    confirmed = false;
    try {
      const result = unwrap<EgressPreview>(
        await api("/admin/console/nodes/egress/preview", {
          method: "POST",
          body: JSON.stringify({
            node_uuid: nodeId,
            inbound_uuid: inboundId,
            host,
            port,
            ...(username.trim() ? { username: username.trim() } : {}),
            ...(password ? { password } : {}),
          }),
        })
      );
      if (
        !result.preview_token ||
        result.state !== "ready" ||
        result.node_uuid !== nodeId ||
        result.inbound_uuid !== inboundId
      )
        throw new Error("preview_target_mismatch");
      preview = result;
    } catch (cause) {
      error =
        cause instanceof Error && cause.message === "preview_target_mismatch"
          ? at("console_egress_target_mismatch")
          : at("console_egress_preview_failed");
    } finally {
      resetSensitive();
      busy = null;
    }
  }

  async function probeRoute() {
    if (!preview?.preview_token || busy) return;
    busy = "probe";
    error = "";
    probe = null;
    try {
      const value = unwrap<ProbeResult>(
        await api("/admin/console/nodes/egress/probe", {
          method: "POST",
          body: JSON.stringify({
            node_uuid: nodeId,
            inbound_uuid: inboundId,
            preview_token: preview.preview_token,
          }),
        })
      );
      if (
        value.expected_exit_ip !== preview.expected_exit_ip ||
        value.state !== "verified" ||
        !value.exit_ip ||
        value.exit_ip !== value.expected_exit_ip
      )
        throw new Error("probe_target_mismatch");
      probe = value;
    } catch {
      error = at("console_egress_probe_failed");
    } finally {
      busy = null;
    }
  }

  async function applyRoute() {
    if (!canApply || !preview?.preview_token) return;
    busy = "apply";
    error = "";
    try {
      const value = unwrap<ApplyResult>(
        await api("/admin/console/nodes/egress/apply", {
          method: "POST",
          body: JSON.stringify({
            node_uuid: nodeId,
            inbound_uuid: inboundId,
            preview_token: preview.preview_token,
          }),
        })
      );
      if (
        value.state !== "applied" ||
        value.node_uuid !== nodeId ||
        value.inbound_uuid !== inboundId
      )
        throw new Error("apply_not_confirmed");
      applied = value;
    } catch {
      error = at("console_egress_apply_failed");
    } finally {
      busy = null;
    }
  }

  function close() {
    resetSensitive();
    preview = null;
    probe = null;
    applied = null;
    onclose();
  }
</script>

<Dialog
  open
  portal
  size="wide"
  class="admin-dialog"
  title={at("console_egress_title")}
  description={at("console_egress_description")}
  closeLabel={at("close")}
  focusKey={busy ?? (applied ? "applied" : preview ? "preview" : capability)}
  onclose={close}
>
  <div class="egress-dialog" aria-busy={Boolean(busy)}>
    <p><strong>{routeName}</strong> · {at("console_egress_route_scope")}</p>
    {#if capability === "loading"}
      <p role="status">{at("console_egress_capability_loading")}</p>
    {:else if capability === "unavailable"}
      <p role="status">{at("console_egress_unavailable")}</p>
      <p class="muted">{at(`console_egress_reason_${capabilityReason}`)}</p>
    {:else}
      <p class="muted">{at("console_egress_secret_notice")}</p>
      <AdminField label={at("console_egress_host")}>
        <Input
          value={host}
          maxlength={253}
          autocomplete="off"
          aria-label={at("console_egress_host")}
          oninput={(event) => (host = event.currentTarget.value.trim())}
        />
      </AdminField>
      <AdminField label={at("console_egress_port")}>
        <Input
          type="number"
          value={port}
          inputmode="numeric"
          maxlength={5}
          aria-label={at("console_egress_port")}
          oninput={(event) => (port = Number(event.currentTarget.value))}
        />
      </AdminField>
      <AdminField label={at("console_egress_username")}>
        <Input
          value={username}
          maxlength={253}
          autocomplete="off"
          aria-label={at("console_egress_username")}
          oninput={(event) => (username = event.currentTarget.value)}
        />
      </AdminField>
      <AdminField label={at("console_egress_password")}>
        <Input
          type="password"
          value={password}
          maxlength={253}
          autocomplete="new-password"
          aria-label={at("console_egress_password")}
          oninput={(event) => (password = event.currentTarget.value)}
        />
      </AdminField>
      <AdminButton disabled={!canPreview} onclick={() => void readPreview()}
        >{at("console_egress_preview")}</AdminButton
      >
      {#if busy === "preview"}<p role="status">{at("console_egress_preview_loading")}</p>{/if}
      {#if error}<p role="alert">{error}</p>{/if}
      {#if preview}
        <section class="egress-review" aria-label={at("console_egress_review")}>
          <h3>{at("console_egress_review")}</h3>
          <p>
            {preview.executable ? at("console_egress_executable") : at("console_egress_blocked")}
          </p>
          {#each preview.changes.filter( (change) => ["host", "port", "username", "password"].includes(change.field) ) as change (change.field)}
            <p>
              {at(`console_egress_${change.field}`)}: {#if change.field === "username" || change.field === "password"}{at(
                  "console_egress_credential_configured"
                )}{:else}{String(change.after ?? at("console_unknown"))}{/if}
            </p>
          {/each}
          {#if preview.executable && preview.expected_exit_ip}<p>
              {at("console_egress_expected_exit")}: {preview.expected_exit_ip}
            </p>{/if}
          {#if preview.executable}<AdminButton
              disabled={Boolean(busy)}
              onclick={() => void probeRoute()}>{at("console_egress_probe")}</AdminButton
            >{/if}
          {#if busy === "probe"}<p role="status">{at("console_egress_probe_loading")}</p>{/if}
          {#if probe}<p
              role={probe.state === "verified" && probe.exit_ip === probe.expected_exit_ip
                ? "status"
                : "alert"}
            >
              {at(
                probe.state === "verified" && probe.exit_ip === probe.expected_exit_ip
                  ? "console_egress_probe_verified"
                  : "console_egress_probe_failed"
              )}{#if probe.exit_ip}
                · {probe.exit_ip}{/if}{#if probe.checked_at}
                · {probe.checked_at}{/if}
            </p>{/if}
          {#if probe?.state === "verified" && probe.exit_ip === probe.expected_exit_ip}
            <label
              ><Checkbox
                checked={confirmed}
                ariaLabel={at("console_egress_confirm")}
                onCheckedChange={(value) => (confirmed = value)}
              /><span>{at("console_egress_confirm")}</span></label
            >
            <AdminButton variant="dangerSoft" disabled={!canApply} onclick={() => void applyRoute()}
              >{at("console_egress_apply")}</AdminButton
            >
          {/if}
          {#if busy === "apply"}<p role="status">{at("console_egress_apply_loading")}</p>{/if}
          {#if applied}<p role="status">{at("console_egress_applied")}</p>{/if}
        </section>
      {/if}
    {/if}
  </div>
</Dialog>

<style>
  .egress-dialog,
  .egress-review {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .egress-dialog p,
  .egress-review h3 {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .muted {
    color: var(--admin-muted);
    font-size: 12px;
  }
  .egress-review {
    border-top: 1px solid var(--admin-border);
    padding-top: 16px;
  }
  .egress-review label {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }
</style>
