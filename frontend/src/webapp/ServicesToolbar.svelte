<script lang="ts">
  import Button from "$components/ui/button.svelte";
  import type { Translate } from "$lib/webapp/types";
  let {
    t,
    install,
    goInstall,
    goServices,
    tab = $bindable(),
    page = $bindable(),
  }: {
    t: Translate;
    install: boolean;
    goInstall: () => void;
    goServices: () => void;
    tab: "services" | "catalog";
    page: number;
  } = $props();
</script>

<div class="services-toolbar">
  <div class="services-tabs" role="group" aria-label={t("wa_services_nav")}>
    <Button
      variant="ghost"
      aria-pressed={!install && tab === "services"}
      onclick={() => {
        tab = "services";
        page = 0;
        if (install) goServices();
      }}>{t("wa_services_nav")}</Button
    >
    <Button
      variant="ghost"
      aria-pressed={install}
      onclick={() => {
        if (!install) goInstall();
      }}>{t("wa_services_connect")}</Button
    >
    <Button
      variant="ghost"
      aria-pressed={!install && tab === "catalog"}
      onclick={() => {
        tab = "catalog";
        page = 0;
        if (install) goServices();
      }}>{t("wa_services_catalog")}</Button
    >
  </div>
</div>

<style>
  .services-toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    justify-content: space-between;
  }
  .services-toolbar > .services-tabs {
    display: flex;
    min-width: 0;
    background: var(--panel-3);
    border-radius: 9px;
    padding: 3px;
    gap: 3px;
    max-width: 100%;
  }
  .services-toolbar :global(.btn) {
    min-height: 36px;
    padding: 7px 12px;
    font-size: 13px;
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }
  .services-toolbar :global(.btn:not(:focus-visible)) {
    box-shadow: none;
  }
  .services-tabs :global(.btn[aria-pressed]) {
    color: var(--muted);
    background: transparent;
    border-color: transparent;
  }
  .services-tabs :global(.btn[aria-pressed="false"]:hover) {
    color: var(--accent-readable);
    background: var(--surface-hover);
  }
  .services-tabs :global(.btn[aria-pressed="true"]) {
    color: var(--accent-readable);
    background: var(--panel);
  }
  .services-tabs :global(.btn[aria-pressed="true"]:not(:focus-visible)) {
    box-shadow: var(--shadow-soft);
  }
  @media (max-width: 767px) {
    .services-toolbar {
      gap: 6px;
    }
    .services-toolbar > .services-tabs {
      flex: 1;
    }
    .services-tabs :global(.btn) {
      flex: 1 1 auto;
    }
    .services-toolbar :global(.btn) {
      min-height: 44px;
      padding: 6px 4px;
      font-size: clamp(12px, 3.45vw, 14px);
    }
  }
</style>
