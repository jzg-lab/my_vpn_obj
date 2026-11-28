<script lang="ts">
  import Dialog from "$components/ui/dialog.svelte";
  import AdminUserPicker from "$components/patterns/admin/AdminUserPicker.svelte";
  import { userDisplayName } from "$lib/admin/users";
  import type { AdminUser } from "$lib/admin/stores/usersStore";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  import ServiceActivationDialog from "../services/ServiceActivationDialog.svelte";

  let {
    api,
    at,
    onclose,
    oncreated,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    onclose: () => void;
    oncreated: (id: number) => void;
  } = $props();
  let customer = $state<AdminUser | null>(null);
</script>

{#if customer?.user_id != null}
  <ServiceActivationDialog
    {api}
    {at}
    userId={Number(customer.user_id)}
    customerName={userDisplayName(customer)}
    {onclose}
    oncreated={() => oncreated(Number(customer?.user_id))}
  />
{:else}
  <Dialog
    open
    portal
    title={at("console_pick_customer")}
    closeLabel={at("close")}
    {onclose}
    class="admin-dialog"
  >
    <AdminUserPicker {at} excludeBanned onselect={(user) => (customer = user)} />
  </Dialog>
{/if}
