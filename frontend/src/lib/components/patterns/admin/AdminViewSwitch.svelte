<script lang="ts">
  import { LayoutDashboard, Menu } from "$components/ui/icons.js";
  import AdminButton from "./AdminButton.svelte";

  type ViewMode = "cards" | "table";
  let {
    value,
    ariaLabel,
    cardsLabel,
    tableLabel,
    onchange,
  }: {
    value: ViewMode;
    ariaLabel: string;
    cardsLabel: string;
    tableLabel: string;
    onchange: (value: ViewMode) => void;
  } = $props();
</script>

<div class="admin-view-switch" role="group" aria-label={ariaLabel}>
  <AdminButton size="sm" aria-pressed={value === "cards"} onclick={() => onchange("cards")}>
    <LayoutDashboard size={14} aria-hidden="true" />{cardsLabel}
  </AdminButton>
  <AdminButton size="sm" aria-pressed={value === "table"} onclick={() => onchange("table")}>
    <Menu size={15} aria-hidden="true" />{tableLabel}
  </AdminButton>
</div>

<style>
  .admin-view-switch {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--admin-border);
    border-radius: 10px;
    background: var(--admin-surface-2);
  }

  .admin-view-switch :global(.admin-btn) {
    min-height: 32px;
    border-color: transparent;
    background: transparent;
    color: var(--admin-muted);
  }

  .admin-view-switch :global(.admin-btn[aria-pressed="true"]) {
    border-color: transparent;
    box-shadow: var(--admin-card-shadow);
    color: var(--accent-readable, var(--accent));
    background: var(--admin-surface);
  }

  @media (max-width: 720px) {
    .admin-view-switch :global(.admin-btn) {
      min-height: 44px;
    }
  }
</style>
