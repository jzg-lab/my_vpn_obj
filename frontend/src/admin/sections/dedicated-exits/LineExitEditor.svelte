<script lang="ts">
  import { untrack } from "svelte";
  import { Input } from "$components/ui";
  import Dialog from "$components/ui/dialog.svelte";
  import { AdminButton, AdminField, AdminSelect } from "$components/patterns/admin";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  import type { ExitLine, LineNote } from "$lib/admin/lineExits";

  let {
    api,
    at,
    line,
    onclose,
    onsaved,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    line: ExitLine;
    onclose: () => void;
    onsaved: (note: LineNote | null) => void;
  } = $props();
  const initial = untrack(() => line.note);
  let ip = $state(initial?.ip_address ?? "");
  let network = $state(initial?.network ?? "unknown");
  let usage = $state(initial?.usage ?? "unknown");
  let busy = $state(false);
  let error = $state("");
  const empty = $derived(!ip.trim() && network === "unknown" && usage === "unknown");
  const items = (values: string[]) =>
    values.map((value) => ({ value, label: at(`line_exit_${value}`) }));
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    error = "";
    busy = true;
    try {
      const result = unwrap(
        await api("/admin/console/line-exits", {
          method: "PUT",
          body: JSON.stringify({
            host_id: line.host.id,
            ip_address: ip.trim() || null,
            network,
            usage,
          }),
        })
      );
      if (!("note" in result)) throw new Error();
      onsaved(result.note);
    } catch (failure) {
      const code =
        failure && typeof failure === "object" && "error" in failure
          ? failure.error
          : failure instanceof Error
            ? failure.message
            : "";
      error = code === "invalid_line_exit_note" ? "line_exit_invalid" : "line_exit_save_failed";
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  open
  title={at(initial ? "line_exit_edit" : "line_exit_add")}
  description={line.host.name}
  closeLabel={at("close")}
  onclose={() => {
    if (!busy) onclose();
  }}
  class="admin-dialog"
>
  <form onsubmit={save}>
    <AdminField label={at("services_exit_ip")} hint={at("line_exit_ip_help")}>
      <Input bind:value={ip} maxlength={45} disabled={busy} />
    </AdminField>
    <AdminField label={at("line_exit_network")}>
      <AdminSelect
        bind:value={network}
        ariaLabel={at("line_exit_network")}
        items={items(["unknown", "residential", "datacenter"])}
        disabled={busy}
      />
    </AdminField>
    <AdminField label={at("line_exit_usage")}>
      <AdminSelect
        bind:value={usage}
        ariaLabel={at("line_exit_usage")}
        items={items(["unknown", "personal", "shared"])}
        disabled={busy}
      />
    </AdminField>
    <p class="admin-muted">{at(initial && empty ? "line_exit_clear_hint" : "line_exit_hint")}</p>
    {#if error}<p role="alert">{at(error)}</p>{/if}
    <div class="admin-dialog-actions">
      <AdminButton disabled={busy} onclick={onclose}>{at("cancel")}</AdminButton>
      <AdminButton type="submit" variant="primary" disabled={busy || (!initial && empty)}
        >{at(busy ? "services_saving" : empty ? "line_exit_clear" : "save")}</AdminButton
      >
    </div>
  </form>
</Dialog>

<style>
  form {
    display: grid;
    gap: 16px;
  }
  p {
    margin: 0;
    line-height: 1.6;
  }
  [role="alert"] {
    color: var(--danger);
  }
</style>
