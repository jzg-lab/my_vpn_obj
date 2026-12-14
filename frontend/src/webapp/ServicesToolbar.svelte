<script lang="ts">
  import Button from "$components/ui/button.svelte";
  import { RefreshCw } from "$components/ui/icons.js";
  import type { Translate } from "$lib/webapp/types";
  let {
    t,
    install,
    loading,
    readAt,
    goInstall,
    goServices,
    tab = $bindable(),
    page = $bindable(),
    onrefresh,
  }: {
    t: Translate;
    install: boolean;
    loading: boolean;
    readAt: string;
    goInstall: () => void;
    goServices: () => void;
    tab: "services" | "catalog";
    page: number;
    onrefresh: () => void;
  } = $props();
</script>

<div class="services-toolbar">
  <div class="services-tabs" role="group" aria-label={t("wa_services_title")}>
    <Button variant={install ? "default" : "secondary"} aria-pressed={install} onclick={goInstall}
      >{t("wa_services_connect")}</Button
    >
    <Button
      variant={!install && tab === "services" ? "default" : "secondary"}
      aria-pressed={!install && tab === "services"}
      onclick={() => {
        if (install) goServices();
        tab = "services";
        page = 0;
      }}>{t("wa_services_title")}</Button
    >
    {#if !install}<Button
        variant={tab === "catalog" ? "default" : "secondary"}
        aria-pressed={tab === "catalog"}
        onclick={() => {
          tab = "catalog";
          page = 0;
        }}>{t("wa_services_catalog")}</Button
      >{/if}
  </div>
  {#if install || tab === "catalog"}
    <Button variant="ghost" disabled={loading} onclick={onrefresh}
      ><RefreshCw size={16} />{t(
        loading && readAt ? "wa_services_refreshing" : "wa_services_refresh"
      )}</Button
    >
  {/if}
</div>

<style>
  .services-toolbar,
  .services-tabs {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .services-toolbar {
    justify-content: space-between;
  }
  .services-toolbar > .services-tabs {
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
    white-space: normal;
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
  .services-tabs :global(.btn[aria-pressed="true"]) {
    color: var(--accent-readable);
    background: var(--panel);
  }
  .services-tabs :global(.btn[aria-pressed="true"]:not(:focus-visible)) {
    box-shadow: var(--shadow-soft);
  }
  @media (max-width: 767px) {
    .services-toolbar :global(.btn) {
      min-height: 44px;
      padding: 6px 10px;
    }
  }
</style>
