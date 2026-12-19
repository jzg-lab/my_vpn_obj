<script lang="ts">
  import { getUsersStore } from "$lib/admin/context";
  import Dialog from "$components/ui/dialog.svelte";
  import { AdminButton } from "$components/patterns/admin";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { serviceDate } from "$lib/webapp/independentServices";
  import {
    serviceErrorKey,
    type ServiceTranslate,
    type UserService,
  } from "$lib/admin/servicePlans";
  import type { components } from "$lib/api/openapi.generated";

  let {
    api,
    at,
    service,
    onclose,
    onsaved,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    service: UserService;
    onclose: (uncertain: boolean) => void;
    onsaved: (deleted: boolean) => void;
  } = $props();
  const users = getUsersStore();
  let busy = $state(false);
  let error = $state("");
  function dismiss() {
    if (!busy) onclose(Boolean(error));
  }
  async function remove() {
    if (busy || service.user_id === null) return;
    const body: components["schemas"]["ServiceDeleteBody"] = {
      user_id: service.user_id,
      expected_revision: service.revision,
    };
    busy = true;
    error = "";
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/services/{service_id}/delete">(
            `/admin/services/${encodeURIComponent(service.id)}/delete`
          ),
          { method: "POST", body: JSON.stringify(body) }
        )
      );
      users.invalidateUsersQueries(body.user_id);
      onsaved(result.deleted);
    } catch (failure) {
      error = serviceErrorKey(failure);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog
  open
  portal
  title={at("services_delete")}
  description={at("services_delete_hint")}
  closeLabel={at("close")}
  class="admin-dialog"
  onclose={dismiss}
>
  <p><strong>{service.name}</strong> · …{service.id.slice(-8)}</p>
  <p>{at("services_expires")} · {serviceDate(service.expires_at)}</p>
  {#if service.exit_ip}<p>{service.exit_ip} · {at("services_delete_exit")}</p>{/if}
  {#if error}<p role="alert">{at(error)}</p>{/if}
  <div class="admin-dialog-actions">
    <AdminButton disabled={busy} onclick={dismiss}>{at("cancel")}</AdminButton>
    <AdminButton variant="danger" disabled={busy} onclick={remove}
      >{at(busy ? "services_saving" : "services_delete_confirm")}</AdminButton
    >
  </div>
</Dialog>

<style>
  p {
    overflow-wrap: anywhere;
  }
</style>
