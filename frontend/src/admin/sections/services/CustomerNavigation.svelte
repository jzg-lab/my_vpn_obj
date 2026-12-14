<script lang="ts">
  import { getContext } from "svelte";
  import { ADMIN_COMPOSITION, type AdminCompositionContext } from "../compositionContext";
  import { AdminButton, AdminViewSwitch } from "$components/patterns/admin";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";
  let {
    at,
    section,
    view = $bindable(),
    onchange,
  }: {
    at: ServiceTranslate;
    section: "users" | "services";
    view: "cards" | "table";
    onchange?: (v: "cards" | "table") => void;
  } = $props();
  const context = getContext<AdminCompositionContext>(ADMIN_COMPOSITION);
</script>

<div class="customer-switches">
  <div role="group" aria-label={at("console_people_services")} class="admin-view-switch">
    {#each ["users", "services"] as tab}
      <AdminButton
        size="sm"
        aria-pressed={section === tab}
        onclick={() => {
          if (tab !== section) context.onNavigateSection(tab);
        }}>{at(tab === "users" ? "console_customer" : "console_lookup_service")}</AdminButton
      >
    {/each}
  </div>
  <AdminViewSwitch
    value={view}
    ariaLabel={at("console_view_mode")}
    cardsLabel={at("console_view_cards")}
    tableLabel={at("console_view_table")}
    onchange={(v) => (onchange ? onchange(v) : (view = v))}
  />
</div>

<style>
  .customer-switches {
    display: flex;
    min-width: 0;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  @media (max-width: 720px) {
    .customer-switches {
      gap: 6px;
    }
  }
</style>
