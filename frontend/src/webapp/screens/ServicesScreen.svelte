<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import ServiceSubscription from "../ServiceSubscription.svelte";
  import CopyLinkField from "$components/patterns/CopyLinkField.svelte";
  import BrandMark from "$lib/webapp/BrandMark.svelte";
  import { RefreshCw, ArrowRight } from "$components/ui/icons.js";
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
    serviceExpiringSoon,
    serviceUsage,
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
    install = false,
    goInstall,
    goServices,
    onHelp,
  }: {
    api: ApiClient["api"];
    t: Translate;
    brand: BrandConfig;
    brandTitle: string;
    copyText: (value: string) => void | Promise<void>;
    install?: boolean;
    goInstall: () => void;
    goServices: () => void;
    onHelp?: (serviceId: string) => void;
  } = $props();
  let tab = $state<"services" | "catalog">("services");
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
  let selectedId = $state("");
  let guideId = $state("");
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
    const currentTab = tab;
    const currentPage = page;
    void revision;
    const controller = new AbortController();
    loading = true;
    failed = false;
    const nextScope = `${currentTab}:${currentPage}`;
    if (scope !== nextScope || scopeApi !== api) {
      scope = nextScope;
      scopeApi = api;
      guideId = "";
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
          if (install) guideId = result.total === 1 ? result.services[0]?.id || "" : "";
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

  async function openDetail(id: string, trigger?: EventTarget | null) {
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
  <p class="service-kind">
    {t(`wa_services_resource_${item.resource_type}`)} · {t(`wa_services_rule_${item.traffic_rule}`)}
  </p>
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
  {@const usage = serviceUsage(service)}
  {@const reset = serviceResetState(service)}
  <dl class="service-facts">
    {#if !compact}<div>
        <dt>
          {t(
            service.usage_error && service.last_usage_sync_at
              ? "wa_services_used_confirmed"
              : "wa_services_used"
          )}
        </dt>
        <dd data-service-usage>
          {usage.remaining === null
            ? t("wa_services_usage_unknown")
            : serviceBytes(service.used_bytes)} /
          {serviceBytes(service.quota_bytes)}
        </dd>
      </div>{/if}
    <div>
      <dt>
        {t(
          service.usage_error && service.last_usage_sync_at
            ? "wa_services_remaining_confirmed"
            : "wa_services_remaining"
        )}
      </dt>
      <dd data-service-remaining>
        {usage.remaining === null ? t("wa_services_usage_unknown") : serviceBytes(usage.remaining)}
        {#if service.usage_error && service.last_usage_sync_at}<small
            >{t("wa_services_confirmed_at", {
              time: serviceDate(service.last_usage_sync_at),
            })}</small
          >{/if}
      </dd>
    </div>
    <div>
      <dt>{t("wa_services_expires")}</dt>
      <dd>
        {serviceDate(
          service.expires_at
        )}{#if serviceExpiringSoon(service, Date.parse(detail?.id === service.id ? detailReadAt : readAt))}<small
            >{t("wa_services_expiry_reminder")}</small
          >{/if}
      </dd>
    </div>
    {#if !compact && service.traffic_rule === "monthly"}
      <div>
        <dt>{t("wa_services_next_reset")}</dt>
        <dd data-service-reset>
          {reset === "ended"
            ? t("wa_services_no_further_reset")
            : reset === "expires_first"
              ? t("wa_services_expires_before_reset")
              : reset === "scheduled"
                ? serviceDate(service.cycle_ends_at)
                : t("wa_services_usage_unknown")}
        </dd>
      </div>
    {/if}
  </dl>
  {#if usage.percent !== null}<progress
      value={compact ? 100 - usage.percent : usage.percent}
      class:exhausted={usage.remaining === 0}
      class:unconfirmed={Boolean(service.usage_error)}
      max="100"
      aria-label={t(compact ? "wa_services_remaining" : "wa_services_used")}
    ></progress>{/if}
  {#if usage.overage !== null && usage.overage > 0}<p class="service-warning">
      {t("wa_services_overage", { amount: serviceBytes(usage.overage) })}
    </p>{/if}
  {#if !compact}<p class="service-sync">
      {t("wa_services_last_sync")}: {service.last_usage_sync_at
        ? serviceDate(service.last_usage_sync_at)
        : t("wa_services_not_synced")}
    </p>
  {/if}
  {#if usage.remaining === null}<p class="service-sync" role="status">
      {t("wa_services_usage_missing")}
    </p>{/if}
  {#if service.cycle_pending}<p class="service-sync" role="status">
      {t("wa_services_cycle_pending")}
    </p>{/if}
  {#if service.sync_pending}<p class="service-sync" role="status">
      {t("wa_services_change_pending")}
    </p>{/if}
  {#if service.usage_error}<p class="service-sync" role="status">
      {t(service.last_usage_sync_at ? "wa_services_usage_stale" : "wa_services_usage_unconfirmed")}
    </p>{/if}
{/snippet}

<main class="content with-nav services-screen">
  <header class="services-header">
    {#if !install}<div class="brand-row">
        <BrandMark {brand} /><strong>{brandTitle}</strong>
      </div>{/if}
    <h1>{t(install ? "wa_services_connect" : "wa_services_nav")}</h1>
  </header>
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
    <Button variant="ghost" disabled={loading} onclick={() => revision++}
      ><RefreshCw size={16} />{t(
        loading && readAt ? "wa_services_refreshing" : "wa_services_refresh"
      )}</Button
    >
  </div>
  <section
    aria-label={t(tab === "services" ? "wa_services_title" : "wa_services_catalog")}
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
        {#if total > 1}
          <p>{t("wa_services_select_connection")}</p>
          <div class="services-tabs">
            {#each services as service (service.id)}
              <Button
                variant={guideId === service.id ? "default" : "secondary"}
                aria-pressed={guideId === service.id}
                onclick={() => (guideId = service.id)}
                >{service.name} · #{service.id.slice(-8)}</Button
              >
            {/each}
          </div>
        {/if}
        {#if guideId}{#key guideId}<ServiceSubscription
              {api}
              {t}
              serviceId={guideId}
              guided
            />{/key}{/if}
      {/if}
    {:else if !install && readAt && tab === "services"}
      {#if !services.length}<Card
          ><h2>{t("wa_services_empty")}</h2>
          <p>{t("wa_services_manual_hint")}</p></Card
        >{/if}
      <div class="services-grid">
        {#each services as service (service.id)}
          <Card data-service-id={service.id}>
            <div class="service-heading">
              <h2>{service.name}</h2>
              <Badge
                wrap
                variant={service.status === "active"
                  ? "success"
                  : service.status === "exhausted"
                    ? "destructive"
                    : "muted"}>{t(serviceStatusKey(serviceDisplayStatus(service)))}</Badge
              >
            </div>
            {@render serviceFacts(service, true)}
            {#if service.status !== "active"}{@render nextStep(service)}{/if}
            <Button
              variant="secondary"
              onclick={(event: MouseEvent) => openDetail(service.id, event.currentTarget)}
              >{t("wa_services_details")}<ArrowRight size={16} /></Button
            >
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
    {#if readAt && total > pageSize}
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
  <p class="service-sync">{t("wa_services_timezone")}</p>
</main>

<Dialog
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
  {#if visibleDetail}
    {@const service = visibleDetail}
    {@const reset = serviceResetState(service)}
    <div class="service-detail">
      <Badge
        wrap
        variant={service.status === "active"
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
  .service-detail {
    min-width: 0;
  }
  .services-header {
    margin: 8px 0 20px;
  }
  h1 {
    margin: 20px 0 8px;
    font-size: 26px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  p {
    line-height: 1.6;
  }
  .service-kind,
  .service-sync,
  dt {
    color: var(--muted);
  }
  .services-toolbar,
  .services-tabs,
  .service-heading {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .services-toolbar {
    justify-content: space-between;
    margin-bottom: 18px;
  }
  .services-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: 16px;
  }
  .services-grid :global(.card) {
    min-width: 0;
    margin: 0;
  }
  .service-heading {
    justify-content: space-between;
    align-items: start;
  }
  .service-heading h2 {
    flex: 1 1 150px;
  }
  .service-facts {
    display: grid;
    gap: 12px;
    margin: 18px 0;
  }
  .service-facts > div {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    flex-wrap: wrap;
  }
  dt {
    font-size: 13px;
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  .service-sync {
    font-size: 12px;
  }
  .service-description {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .service-next-step {
    display: grid;
    justify-items: start;
    gap: 8px;
    margin: 12px 0;
  }
  .service-next-step p {
    margin: 0;
  }
  .service-explanation {
    margin: 12px 0;
  }
  .service-explanation summary {
    cursor: pointer;
    margin-bottom: 8px;
  }
  [data-service-remaining] small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  .service-warning {
    color: var(--danger, #e44b4b);
  }
  progress.exhausted {
    accent-color: var(--danger, #e44b4b);
  }
  progress.unconfirmed {
    accent-color: var(--muted);
  }
  progress {
    width: 100%;
    height: 8px;
    accent-color: var(--accent);
  }
</style>
