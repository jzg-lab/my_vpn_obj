<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import ServiceConnectionPicker from "../ServiceConnectionPicker.svelte";
  import ServicesToolbar from "../ServicesToolbar.svelte";
  import ServiceHelp from "../ServiceHelp.svelte";
  import ServiceQuota from "../ServiceQuota.svelte";
  import ServiceSubscription from "../ServiceSubscription.svelte";
  import CopyLinkField from "$components/patterns/CopyLinkField.svelte";
  import BrandMark from "$lib/webapp/BrandMark.svelte";
  import {
    RefreshCw,
    ArrowRight,
    UserRound,
    Info,
    CheckCircle2,
    QrCode,
    ChevronRight,
  } from "$components/ui/icons.js";
  import Button from "$components/ui/button.svelte";
  import Card from "$components/ui/card.svelte";
  import Badge from "$components/ui/badge.svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { AdminPagination } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi.js";
  import { serviceBytes } from "$lib/admin/servicePlans.js";
  import { isTemporaryServiceReadFailure } from "$lib/webapp/serviceReadFailure";
  import {
    serviceDate,
    serviceResetState,
    serviceStatusKey,
    serviceDisplayStatus,
    serviceNextStepKey,
    type UserService,
    type CatalogPlan,
  } from "$lib/webapp/independentServices.js";
  import type { Translate, BrandConfig } from "$lib/webapp/types.js";

  let {
    api,
    t,
    brand,
    brandTitle,
    copyText,
    customerName = "",
    avatarUrl = "",
    onAccount,
    onSupport,
    install = false,
    tab = $bindable("services"),
    goInstall,
    goServices,
    onHelp,
  }: {
    api: ApiClient["api"];
    t: Translate;
    brand: BrandConfig;
    brandTitle: string;
    copyText: (value: string) => void | Promise<void>;
    customerName?: string;
    avatarUrl?: string;
    onAccount: () => void;
    onSupport?: () => void;
    install?: boolean;
    tab?: "services" | "catalog";
    goInstall: () => void;
    goServices: () => void;
    onHelp?: (serviceId: string) => void;
  } = $props();
  let failedAvatar = $state("");
  let page = $state(0);
  let revision = $state(0);
  let services = $state<UserService[]>([]);
  let plans = $state<CatalogPlan[]>([]);
  let total = $state(0);
  let loading = $state(true);
  let failed = $state(false);
  let readAt = $state("");
  let scope = "";
  let scopeApi: ApiClient["api"] | undefined;
  let intent = $state<"details" | "connect" | "guide">("details");
  let selectedId = $state("");
  let connectionId = $state("");
  const selectedPlan = $derived(services.find((item) => item.id === connectionId));
  let detail = $state<UserService | null>(null);
  let detailLoading = $state(false);
  let detailFailed = $state(false);
  const visibleDetail = $derived(
    detail ?? (detailLoading ? services.find((item) => item.id === selectedId) : null)
  );
  let detailReadAt = $state("");
  let detailController: AbortController | undefined;
  let detailTrigger: HTMLElement | null = null;
  const pageSize = 10;

  $effect(() => {
    const currentTab = install ? "services" : tab;
    const currentPage = page;
    void revision;
    const controller = new AbortController();
    loading = true;
    failed = false;
    const nextScope = `${currentTab}:${currentPage}`;
    if (scope !== nextScope || scopeApi !== api) {
      scope = nextScope;
      scopeApi = api;
      connectionId = "";
      services = [];
      plans = [];
      total = 0;
      readAt = "";
      detailController?.abort();
      selectedId = "";
      detail = null;
      detailReadAt = "";
      detailTrigger = null;
    }
    void (async () => {
      try {
        const query = `?limit=${pageSize}&offset=${currentPage * pageSize}`;
        if (currentTab === "services") {
          const result = unwrap(
            await api(
              builtApiPath<"/api/services">(
                `/services${query}${install ? "&connectable=true" : ""}`
              ),
              {
                signal: controller.signal,
              }
            )
          );
          if (controller.signal.aborted) return;
          services = result.services;
          total = result.total;
          if (install) {
            // A refresh must never switch an existing selection to a different service.
            if (connectionId) {
              if (!result.services.some((item) => item.id === connectionId)) connectionId = "";
            } else if (result.total === 1) connectionId = result.services[0]?.id || "";
          }
        } else {
          const result = unwrap(
            await api(builtApiPath<"/api/service-catalog">(`/service-catalog${query}`), {
              signal: controller.signal,
            })
          );
          if (controller.signal.aborted) return;
          plans = result.plans;
          total = result.total;
        }
        readAt = new Date().toISOString();
        if (currentPage > 0 && currentPage * pageSize >= total)
          page = Math.max(0, Math.ceil(total / pageSize) - 1);
      } catch (error) {
        if (!controller.signal.aborted) {
          failed = true;
          if (!isTemporaryServiceReadFailure(error)) {
            services = [];
            plans = [];
            total = 0;
            readAt = "";
            detailController?.abort();
            detail = null;
            selectedId = "";
          }
        }
      } finally {
        if (!controller.signal.aborted) loading = false;
      }
    })();
    return () => controller.abort();
  });

  async function openDetail(
    id: string,
    trigger?: EventTarget | null,
    action: typeof intent = "details"
  ) {
    if (trigger) intent = action;
    if (trigger instanceof HTMLElement) detailTrigger = trigger;
    detailController?.abort();
    const controller = new AbortController();
    detailController = controller;
    if (selectedId !== id) {
      detail = null;
      detailReadAt = "";
    }
    selectedId = id;
    detailLoading = true;
    detailFailed = false;
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/services/{service_id}">(`/services/${encodeURIComponent(id)}`),
          {
            signal: controller.signal,
          }
        )
      );
      if (!controller.signal.aborted) {
        if (result.service.id !== id) {
          detail = null;
          detailReadAt = "";
          detailFailed = true;
          return;
        }
        detail = result.service;
        detailReadAt = new Date().toISOString();
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        detailFailed = true;
        if (!isTemporaryServiceReadFailure(error)) {
          detail = null;
          detailReadAt = "";
        }
      }
    } finally {
      if (!controller.signal.aborted) detailLoading = false;
    }
  }
  async function closeDetail() {
    detailController?.abort();
    selectedId = "";
    detail = null;
    detailReadAt = "";
    await tick();
    if (!selectedId && detailTrigger?.isConnected) detailTrigger.focus();
  }
  onDestroy(() => detailController?.abort());
</script>

{#snippet terms(item: UserService | CatalogPlan)}
  <div class="service-kind">
    <span class="service-kind-resource">{t(`wa_services_resource_${item.resource_type}`)}</span>
    <span class="service-kind-rule">{t(`wa_services_rule_${item.traffic_rule}`)}</span>
  </div>
{/snippet}

{#snippet nextStep(service: UserService, inDetail = false)}
  <div class="service-next-step" data-service-next-step>
    <p>
      {t(
        inDetail && service.status === "active" && !service.sync_pending
          ? "wa_services_next_import_detail"
          : serviceNextStepKey(service)
      )}
    </p>
    {#if onHelp}<Button variant="secondary" onclick={() => onHelp?.(service.id)}
        >{t("wa_services_contact")}</Button
      >{/if}
  </div>
{/snippet}

{#snippet serviceFacts(service: UserService, compact = false)}
  <ServiceQuota
    {t}
    {service}
    {compact}
    readAt={detail?.id === service.id ? detailReadAt : readAt}
  />
{/snippet}

<main class="content with-nav services-screen">
  <header class="services-header">
    <div class="services-brand-row">
      <div class="brand-row"><BrandMark {brand} independent /><strong>{brandTitle}</strong></div>
      <Button
        variant="ghost"
        class="refresh-services"
        aria-disabled={loading}
        aria-label={t(loading && readAt ? "wa_services_refreshing" : "wa_services_refresh")}
        onclick={() => {
          if (!loading) revision++;
        }}><RefreshCw size={16} /></Button
      >
      <Button
        class="customer-avatar"
        variant="ghost"
        onclick={onAccount}
        aria-label={t("wa_services_account")}
      >
        {#if avatarUrl && avatarUrl !== failedAvatar}<img
            src={avatarUrl}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            onerror={() => (failedAvatar = avatarUrl)}
          />
        {:else}<UserRound size={22} />{/if}
      </Button>
    </div>
    <h1 class="visually-hidden">
      {t(
        install
          ? "wa_services_connect"
          : tab === "catalog"
            ? "wa_services_catalog"
            : "wa_services_nav"
      )}
    </h1>
  </header>
  <ServicesToolbar {t} {install} {goInstall} {goServices} bind:tab bind:page />
  {#if !install && tab === "services"}
    <div class="service-intro">
      <div class="service-customer-summary">
        <div>
          <span>{t("wa_services_welcome")}</span><strong
            >{customerName.trim() || t("wa_services_account")}</strong
          >
        </div>
        {#if readAt && tab === "services" && !failed}
          <span class="service-count"
            ><CheckCircle2 size={16} />{t("wa_services_total_count", { count: total })}</span
          >
        {/if}
      </div>
      <p class="service-notice"><Info size={17} />{t("wa_services_independent_hint")}</p>
    </div>
  {/if}
  <section
    aria-label={t(
      install
        ? "wa_services_connect"
        : tab === "services"
          ? "wa_services_title"
          : "wa_services_catalog"
    )}
    aria-busy={loading}
  >
    {#if failed}<Card
        ><p role="alert">
          {t("wa_services_load_failed")}
          {readAt
            ? t("wa_services_snapshot_stale", { time: serviceDate(readAt) })
            : t("wa_services_snapshot_unknown")}
        </p>
        <Button variant="secondary" onclick={() => revision++}>{t("wa_services_retry")}</Button
        ></Card
      >
    {:else if loading && !readAt}<Card
        ><p role="status">
          {t(tab === "services" ? "wa_services_loading_list" : "wa_services_loading_catalog")}
        </p></Card
      >{/if}
    {#if install && readAt && !failed}
      {#if !services.length}<Card
          ><p>{t("wa_services_connection_unavailable")}</p>
          <Button variant="secondary" onclick={goServices}>{t("wa_services_home_open")}</Button
          ></Card
        >
      {:else}
        <ServiceConnectionPicker
          {t}
          {services}
          {total}
          {loading}
          selected={selectedPlan}
          onselect={(id) => (connectionId = id)}
        />
        {#if selectedPlan && !loading}
          {#key selectedPlan.id}
            <ServiceSubscription {api} {t} serviceId={selectedPlan.id} mode="install" />
          {/key}
        {/if}
      {/if}
    {:else if !install && readAt && tab === "services"}
      {#if !services.length}<Card
          ><h2>{t("wa_services_empty")}</h2>
          <p>{t("wa_services_manual_hint")}</p></Card
        >{/if}
      <div class="services-grid">
        {#each services as service (service.id)}
          {@const canConnect = service.status === "active" && !service.sync_pending && !failed}
          <Card data-service-id={service.id}>
            <div class="service-heading">
              <div class="service-title">
                <h2>
                  {#if canConnect}<button
                      class="plan-title"
                      type="button"
                      aria-label={t("wa_services_details")}
                      title={t("wa_services_details")}
                      onclick={(event) => openDetail(service.id, event.currentTarget)}
                      >{service.name}<ChevronRight size={16} /></button
                    >{:else}{service.name}{/if}
                </h2>
                {@render terms(service)}
              </div>
              <Badge
                wrap
                variant={serviceDisplayStatus(service) === "active"
                  ? "success"
                  : service.status === "exhausted"
                    ? "destructive"
                    : "muted"}>{t(serviceStatusKey(serviceDisplayStatus(service)))}</Badge
              >
            </div>
            {@render serviceFacts(service, true)}
            {#if serviceDisplayStatus(service) !== "active"}{@render nextStep(service)}{/if}
            <div class="service-card-actions">
              {#if canConnect}
                <Button
                  onclick={(event: MouseEvent) =>
                    openDetail(service.id, event.currentTarget, "connect")}
                  ><QrCode size={17} />{t("wa_services_card_connect")}</Button
                >
                <Button
                  variant="secondary"
                  onclick={(event: MouseEvent) =>
                    openDetail(service.id, event.currentTarget, "guide")}
                  >{t("wa_services_usage_guide")}</Button
                >
              {:else}
                <Button
                  variant="secondary"
                  onclick={(event: MouseEvent) => openDetail(service.id, event.currentTarget)}
                  >{t("wa_services_details")}<ArrowRight size={16} /></Button
                >{/if}
            </div>
          </Card>
        {/each}
      </div>
    {:else if !install && readAt}
      <p>{t("wa_services_manual_hint")}</p>
      {#if !plans.length}<Card><p>{t("wa_services_catalog_empty")}</p></Card>{/if}
      <div class="services-grid">
        {#each plans as plan (plan.id)}
          <Card>
            <h2>{plan.name}</h2>
            {@render terms(plan)}
            {#if plan.description}<p class="service-description">{plan.description}</p>{/if}
            <dl class="service-facts">
              <div>
                <dt>{t("wa_services_quota")}</dt>
                <dd>{serviceBytes(plan.quota_bytes)}</dd>
              </div>
              <div>
                <dt>{t("wa_services_validity")}</dt>
                <dd>{t("wa_services_days", { days: plan.validity_days })}</dd>
              </div>
              <div>
                <dt>{t("wa_services_price")}</dt>
                <dd>{plan.price} {plan.currency}</dd>
              </div>
            </dl>
          </Card>
        {/each}
      </div>
    {/if}
    {#if readAt && total > pageSize && !(install && selectedPlan)}
      <AdminPagination
        appearance="webapp"
        disabled={loading || failed}
        {page}
        {total}
        pageCount={Math.ceil(total / pageSize)}
        onPageChange={(value) => (page = value)}
        prevLabel={t("wa_services_previous")}
        nextLabel={t("wa_services_next")}
        pageLabel={t("wa_services_page")}
        ofLabel="/"
        totalLabel={t("wa_services_count")}
        jumpLabel={t("wa_services_page")}
        jumpAriaLabel={t("wa_services_page")}
        goLabel={t("wa_services_go")}
      />
    {/if}
  </section>
  {#if !install && tab === "services"}
    <ServiceHelp {t} {onSupport} />
  {/if}
  <p class="service-sync">{t("wa_services_timezone")}</p>
</main>

<Dialog
  class="service-page-dialog"
  open={Boolean(selectedId)}
  title={visibleDetail?.name || t("wa_services_details")}
  closeLabel={t("wa_close")}
  focusKey={`${detailLoading}:${detailFailed}`}
  onclose={closeDetail}
>
  {#if detailFailed}<p role="alert">
      {t("wa_services_load_failed")}
      {detailReadAt
        ? t("wa_services_snapshot_stale", { time: serviceDate(detailReadAt) })
        : t("wa_services_snapshot_unknown")}
    </p>
    <Button onclick={() => openDetail(selectedId)}>{t("wa_services_retry")}</Button>
  {:else if detailLoading}<p role="status">{t("wa_services_refreshing")}</p>{/if}
  {#if intent !== "details" && visibleDetail && !detailLoading && !detailFailed && visibleDetail.status === "active" && !visibleDetail.sync_pending}
    {#key visibleDetail.id}<ServiceSubscription
        {api}
        {t}
        serviceId={visibleDetail.id}
        mode={intent}
      />{/key}
  {:else if visibleDetail && (intent === "details" || !detailLoading)}
    {@const service = visibleDetail}
    {@const reset = serviceResetState(service)}
    <div class="service-detail">
      <Badge
        wrap
        variant={serviceDisplayStatus(service) === "active"
          ? "success"
          : service.status === "exhausted"
            ? "destructive"
            : "muted"}>{t(serviceStatusKey(serviceDisplayStatus(service)))}</Badge
      >
      {@render terms(service)}
      <details class="service-explanation">
        <summary>{t("wa_services_id")}: …{service.id.slice(-8)}</summary>
        <CopyLinkField
          value={service.id}
          inputLabel={t("wa_services_id")}
          copyLabel={t("wa_copy")}
          oncopy={copyText}
        />
      </details>
      {#if service.description}<p class="service-description">{service.description}</p>{/if}
      {@render serviceFacts(service)}
      <dl class="service-facts">
        <div>
          <dt>{t("wa_services_started")}</dt>
          <dd>{serviceDate(service.starts_at)}</dd>
        </div>
        {#if service.resource_type === "dedicated"}<div>
            <dt>{t("wa_services_exit")}</dt>
            <dd>
              {service.exit_ip || "—"} · {t(
                service.exit_verified ? "wa_services_exit_verified" : "wa_services_exit_pending"
              )}
            </dd>
          </div>{/if}
      </dl>
      {#if !detailLoading && !detailFailed}{@render nextStep(service, true)}{/if}
      {#if !detailLoading && !detailFailed && service.status === "active" && !service.sync_pending}
        {#key service.id}<ServiceSubscription {api} {t} serviceId={service.id} />{/key}
      {:else if !detailLoading}<p>
          {t(
            service.status === "pending"
              ? "wa_services_connection_pending"
              : "wa_services_connection_unavailable"
          )}
        </p>
      {/if}
      <details class="service-explanation">
        <summary>{t("wa_services_explanation")}</summary>
        {#if service.traffic_rule === "monthly" && reset !== "expires_first" && reset !== "ended"}<p
            class="service-sync"
          >
            {t("wa_services_monthly_hint")}
          </p>{/if}
        <p class="service-sync">{t("wa_services_connection_unmeasured")}</p>
        <p class="service-sync">{t("wa_services_help_evidence")}</p>
      </details>
      <p class="service-sync">{t("wa_services_timezone")}</p>
    </div>
  {/if}
</Dialog>

<style>
  .services-screen,
  .service-detail,
  .service-title {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .services-screen,
  .service-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-content: start;
  }
  .service-intro,
  .services-header {
    display: grid;
    gap: 12px;
  }
  .services-brand-row,
  .service-customer-summary,
  .service-heading,
  .service-card-actions,
  .service-kind,
  .service-count,
  .service-notice {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .services-brand-row,
  .service-customer-summary,
  .service-heading {
    justify-content: space-between;
  }
  .services-brand-row {
    min-height: 56px;
    padding-block: 4px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 6px;
  }
  .services-brand-row .brand-row {
    overflow-wrap: anywhere;
    margin: 0;
    font-size: 16px;
    min-width: 0;
  }
  .services-brand-row :global(.refresh-services) {
    margin-left: auto;
    min-width: 40px;
    padding: 6px;
    color: var(--muted);
  }
  .services-brand-row :global(.refresh-services[aria-disabled="true"]) {
    cursor: progress;
    background: var(--panel-3);
  }
  .services-brand-row :global(.customer-avatar) {
    background: var(--panel-3);
    width: 44px;
    height: 44px;
    padding: 6px;
    flex-shrink: 0;
    border-radius: 50%;
    color: var(--muted);
  }
  .services-brand-row :global(.customer-avatar img) {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    object-fit: cover;
  }
  .service-customer-summary > div {
    display: grid;
    gap: 3px;
    min-width: 0;
  }
  .service-customer-summary > div > span {
    font-size: 14px;
    color: var(--muted);
  }
  .service-customer-summary strong {
    font-size: 22px;
    line-height: 1.35;
    font-weight: 600;
  }
  .service-count {
    max-width: 53%;
    flex-shrink: 0;
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--success-soft);
    color: var(--accent-readable);
    font-size: 13px;
    font-weight: 600;
    gap: 6px;
  }
  .service-count :global(svg),
  .service-notice :global(svg) {
    flex-shrink: 0;
  }
  .service-notice {
    align-items: flex-start;
    border-radius: 8px;
    background: var(--panel-2);
    border: 1px solid var(--border);
    color: var(--muted);
    font-size: 13px;
    line-height: 20px;
    padding: 11px 12px;
    margin: 0;
  }
  .service-notice :global(svg) {
    color: var(--accent);
    margin-top: 2px;
  }
  .visually-hidden {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
    white-space: nowrap;
  }
  h1,
  h2,
  p {
    margin: 0;
  }
  h1 {
    font-size: 22px;
    line-height: 1.4;
  }
  h2 {
    font-size: 16px;
    font-weight: 600;
    line-height: 24px;
  }
  .service-kind,
  .service-card-actions {
    flex-wrap: wrap;
  }
  .services-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr));
    gap: 16px;
  }
  .services-grid :global(.card:only-child) {
    max-width: 560px;
    width: 100%;
  }
  .services-grid :global(.card) {
    padding: 18px;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    overflow-wrap: anywhere;
    background: var(--panel);
    box-shadow: var(--shadow-soft);
    border: 1px solid var(--border);
    border-radius: 10px;
  }
  .plan-title {
    display: flex;
    align-items: center;
    gap: 4px;
    color: inherit;
    font: inherit;
    text-align: start;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .plan-title :global(svg) {
    color: var(--muted);
    flex-shrink: 0;
  }
  .service-heading {
    align-items: flex-start;
  }
  .service-heading :global(.badge) {
    flex: 0 0 auto;
    max-width: 48%;
  }
  .service-heading :global(.badge)::before {
    content: "";
    width: 6px;
    height: 6px;
    flex-shrink: 0;
    border-radius: 50%;
    background: currentColor;
    margin-right: 4px;
  }
  .service-title {
    display: grid;
    gap: 7px;
  }
  .service-kind {
    gap: 6px;
  }
  .service-kind span {
    padding: 3px 8px;
    background: var(--panel-2);
    font-size: 12px;
    line-height: 1.4;
    color: var(--muted);
    border-radius: 4px;
  }
  .service-kind .service-kind-resource {
    color: var(--info-text);
    background: var(--info-soft);
  }
  .service-facts {
    display: grid;
    gap: 8px;
    font-size: 13px;
    margin: 0;
  }
  .service-facts > div {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px;
  }
  dt,
  .service-sync,
  .service-description {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .service-description {
    white-space: pre-wrap;
  }
  .service-sync,
  .service-next-step {
    font-size: 12px;
    line-height: 1.6;
  }
  .service-next-step {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    color: var(--muted);
  }
  .service-next-step :global(.btn) {
    padding: 6px 10px;
    font-size: 12px;
    min-height: 36px;
  }
  .service-card-actions {
    margin-top: auto;
  }
  .service-card-actions :global(.btn) {
    flex: 1 1 100px;
    min-width: 0;
    padding: 9px 10px;
    font-size: 14px;
    min-height: 44px;
    white-space: normal;
    line-height: 1.4;
  }
  .service-card-actions :global(.btn-primary) {
    flex-grow: 3;
  }
  .service-explanation summary {
    cursor: pointer;
  }
  .service-explanation {
    font-size: 13px;
  }
  @media (min-width: 768px) {
    .services-brand-row {
      justify-self: end;
      grid-area: 1/1;
      min-height: 0;
      border: none;
      margin: 0;
      padding: 0;
    }
    .services-brand-row .brand-row,
    .services-brand-row :global(.customer-avatar) {
      display: none;
    }
    .services-header {
      grid-template-columns: minmax(0, 1fr);
    }
    .services-header h1.visually-hidden {
      grid-area: 1/1;
      padding-right: 50px;
      align-self: center;
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
      order: -1;
      white-space: normal;
    }
  }
  @media (max-width: 767px) {
    .services-grid :global(.card) {
      padding: 16px;
    }
  }
</style>
