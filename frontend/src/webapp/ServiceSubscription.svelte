<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { ChevronRight, LockKeyhole, ScanQrCode, Smartphone } from "$components/ui/icons.js";
  import QrCodeTile from "$components/patterns/webapp/QrCodeTile.svelte";
  import QrImageActions from "$components/patterns/webapp/QrImageActions.svelte";
  import Button from "$components/ui/button.svelte";
  import CopyLinkField from "$components/patterns/CopyLinkField.svelte";
  import { lazyScreen } from "$lib/webapp/lazyScreen.svelte.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi.js";
  import type { Translate } from "$lib/webapp/types.js";

  let {
    api,
    serviceId,
    t,
    mode = "manual",
  }: {
    mode?: "manual" | "connect" | "guide" | "install";
    api: ApiClient["api"];
    serviceId: string;
    t: Translate;
  } = $props();
  const quick = $derived(mode === "connect" || mode === "install");
  let url = $state("");
  let busy = $state(false);
  let failed = $state(false);
  let copied = $state(false);
  let copyFailed = $state(false);
  let controller: AbortController | undefined;
  let guideController: AbortController | undefined;
  let guideConfig = $state<Record<string, unknown> | null>(null);
  let guideLoading = $state(false);
  let guideFailed = $state(false);
  const guideScreen = lazyScreen(() => import("./screens/InstallGuideScreen.svelte"));
  async function loadGuide() {
    guideScreen.load();
    if (guideConfig || guideLoading) return;
    guideController?.abort();
    const current = new AbortController();
    guideController = current;
    guideLoading = true;
    guideFailed = false;
    try {
      const result = unwrap(
        await api(builtApiPath<"/api/service-guides">("/service-guides"), {
          signal: current.signal,
        })
      );
      if (!current.signal.aborted) guideConfig = result.config;
    } catch {
      if (!current.signal.aborted) guideFailed = true;
    } finally {
      if (!current.signal.aborted) guideLoading = false;
    }
  }
  async function load() {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    busy = true;
    failed = false;
    url = "";
    copied = false;
    copyFailed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/services/{service_id}/subscription">(
            `/services/${encodeURIComponent(serviceId)}/subscription`
          ),
          { signal: current.signal }
        )
      );
      if (current.signal.aborted) return;
      if (result.subscription.service_id !== serviceId || !result.subscription.subscription_url) {
        failed = true;
        return;
      }
      url = result.subscription.subscription_url;
    } catch {
      if (!current.signal.aborted) failed = true;
    } finally {
      if (!current.signal.aborted) busy = false;
    }
  }
  async function copy(value: string) {
    copyFailed = false;
    try {
      await navigator.clipboard.writeText(value);
      if (url === value) copied = true;
    } catch {
      if (url === value) {
        copied = false;
        copyFailed = true;
      }
    }
  }
  onMount(() => {
    if (quick) void load();
    if (mode === "guide") void loadGuide();
  });
  onDestroy(() => {
    controller?.abort();
    guideController?.abort();
  });
</script>

{#snippet guideContent()}
  {#if guideScreen.component && guideConfig}
    {@const Guide = guideScreen.component}
    <Guide
      serviceMode
      showSubscriptionQr={mode !== "install"}
      serviceConfig={guideConfig}
      currentLang={typeof document === "undefined" ? "ru" : document.documentElement.lang}
      subscription={{ config_link: url }}
      {t}
      copyText={async (value) => copy(value)}
      openExternalLink={(value) => window.open(value, "_blank", "noopener,noreferrer")}
    />
  {:else if guideFailed || guideScreen.failed}
    <p role="alert">{t("wa_install_unavailable")}</p>
    <Button onclick={loadGuide}>{t("wa_install_retry")}</Button>
  {:else}
    <p role="status">{t("wa_install_loading")}</p>
  {/if}
{/snippet}

<section
  class="service-subscription"
  class:quick-import={quick}
  class:connection-page={mode === "install"}
  aria-label={t(mode === "guide" ? "wa_services_usage_guide" : "wa_services_subscription")}
>
  {#if mode === "guide"}{@render guideContent()}{/if}
  {#if failed}
    <p role="alert">{t("wa_services_delivery_failed")}</p>
  {/if}
  {#if mode === "manual" || failed}
    <Button disabled={busy} onclick={load}>
      {t(
        failed
          ? "wa_services_retry"
          : url
            ? "wa_services_subscription_refresh"
            : "wa_services_subscription"
      )}
    </Button>
  {/if}
  {#if busy}<p role="status">{t("wa_loading")}</p>{/if}
  {#if url}
    {#if quick}
      <div class="quick-heading">
        <ScanQrCode size={20} />
        <strong>{t("wa_services_subscription")}</strong>
      </div>
      <p>{t("wa_services_import_hint")}</p>
      <div class="quick-code">
        <QrImageActions value={url} {t} filename="subscription-qr.png" layout="icon-column">
          {#snippet preview()}
            <QrCodeTile value={url} alt={t("wa_install_qr_alt")} />
          {/snippet}
        </QrImageActions>
      </div>
    {/if}
    <CopyLinkField
      value={url}
      inputLabel={t("wa_services_subscription")}
      copyLabel={t(copied ? "wa_copied" : "wa_copy")}
      {copied}
      oncopy={copy}
    />
    {#if copyFailed}<p role="alert">{t("wa_services_copy_manually")}</p>{/if}
    <p class="private-note"><LockKeyhole size={15} />{t("wa_services_subscription_private")}</p>
    {#if mode === "manual"}
      <p>{t("wa_services_subscription_import")}</p>
      <p>{t("wa_services_subscription_update")}</p>
    {/if}
  {/if}
  {#if mode === "install" || (mode === "manual" && url)}
    <details
      class="service-guide"
      ontoggle={(event) => event.currentTarget.open && void loadGuide()}
    >
      <summary>
        <Smartphone size={18} />
        {t("wa_services_usage_guide")}
        <ChevronRight size={18} />
      </summary>
      {@render guideContent()}
    </details>
  {/if}
</section>

<style>
  .service-subscription {
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  p {
    margin: 0;
    color: var(--muted);
    line-height: 1.6;
    overflow-wrap: anywhere;
  }
  .quick-import {
    gap: 12px;
    font-size: 14px;
  }
  .quick-heading,
  .private-note {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .quick-heading {
    font-size: 16px;
    color: var(--accent-readable);
  }
  .quick-code {
    display: grid;
    justify-items: center;
    min-width: 0;
    padding: 14px 8px;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
  }
  .private-note {
    align-items: flex-start;
    font-size: 12px;
  }
  .private-note :global(svg) {
    flex-shrink: 0;
    margin-top: 2px;
    color: var(--accent);
  }
  .service-guide {
    min-width: 0;
  }
  .service-guide summary {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    cursor: pointer;
    font-weight: 600;
    color: var(--accent-readable);
    list-style: none;
  }
  .service-guide summary::-webkit-details-marker {
    display: none;
  }
  .service-guide summary :global(svg:last-child) {
    margin-inline-start: auto;
  }
  .service-guide[open] summary :global(svg:last-child) {
    transform: rotate(90deg);
  }
  .connection-page {
    padding: clamp(14px, 2vw, 24px);
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-soft);
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
  }
  .connection-page .service-guide {
    grid-column: 1 / -1;
    border-top: 1px solid var(--border);
    padding-top: 8px;
    margin-bottom: -6px;
  }
  .connection-page .quick-heading {
    font-size: 18px;
    color: var(--text);
  }
  .connection-page .quick-heading :global(svg) {
    color: var(--accent);
  }
  @media (min-width: 1024px) {
    .connection-page:has(.quick-code) {
      grid-template-columns: minmax(240px, 30%) minmax(0, 1fr);
      grid-template-rows: 1fr auto auto 1fr auto;
      column-gap: clamp(20px, 3vw, 40px);
      row-gap: 14px;
    }
    .connection-page .quick-heading {
      align-self: end;
    }
    .connection-page .private-note {
      align-self: start;
    }
    .connection-page .quick-code {
      grid-column: 1;
      grid-row: 1 / 5;
    }
  }
</style>
