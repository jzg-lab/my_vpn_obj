<script lang="ts">
  import Relationships from "../Relationships.svelte";
  import { onDestroy } from "svelte";
  import Dialog from "$components/ui/dialog.svelte";
  import { AdminButton, AdminEntityLink } from "$components/patterns/admin/index.js";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { customerLabel, refreshPendingDeletion } from "$lib/admin/consoleServices";
  import type { components } from "$lib/api/openapi.generated";
  import { serviceBytes, type ServiceTranslate } from "$lib/admin/servicePlans";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { isTemporaryServiceReadFailure } from "$lib/webapp/serviceReadFailure";
  import ServiceActions from "./ServiceActions.svelte";
  import ServiceUsageVisual from "./ServiceUsageVisual.svelte";

  let {
    api,
    at,
    serviceId,
    diagnosticsOnly = false,
    routePrefix = "",
    onOpenUserCard,
    onclose,
    ondeletion = onclose,
  }: {
    api: ApiClient["api"];
    at: ServiceTranslate;
    serviceId: string;
    diagnosticsOnly?: boolean;
    routePrefix?: string;
    onOpenUserCard: (id: unknown) => void;
    onclose: () => void;
    ondeletion?: (deleted: boolean) => void;
  } = $props();
  let row = $state<components["schemas"]["ConsoleServiceDetailOut"] | null>(null);
  let failed = $state(false);
  let loading = $state(true);
  let readAt = $state("");
  let scope = "";
  let scopeApi: ApiClient["api"] | undefined;
  let actionOpen = $state(false);
  const ownerId = $derived(row?.service.user_id == null ? null : (row?.customer.user_id ?? null));
  let request = 0;
  let controller: AbortController | null = null;
  const connectionTimes = [
    "attempted_at",
    "sync_attempted_at",
    "usage_attempted_at",
    "revoked_at",
  ] as const;
  async function load(id: string) {
    const token = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    failed = false;
    if (scope !== id || scopeApi !== api) {
      scope = id;
      scopeApi = api;
      row = null;
      readAt = "";
    }
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/console/services/{service_id}">(
            `/admin/console/services/${encodeURIComponent(id)}`
          ),
          { signal: controller.signal }
        )
      );
      if (request === token) {
        if (result.service.id !== id) {
          row = null;
          readAt = "";
          failed = true;
          return;
        }
        row = result;
        readAt = new Date().toISOString();
      }
    } catch (error) {
      if (request === token) {
        if (
          row &&
          error &&
          typeof error === "object" &&
          "error" in error &&
          error.error === "service_not_found"
        ) {
          ondeletion(true);
          return;
        }
        failed = true;
        if (!isTemporaryServiceReadFailure(error)) {
          row = null;
          readAt = "";
        }
      }
    } finally {
      if (request === token) loading = false;
    }
  }
  $effect(() => {
    void load(serviceId);
  });
  $effect(() =>
    refreshPendingDeletion(
      !loading && !failed && !actionOpen && Boolean(row?.service.delete_pending),
      () => void load(serviceId)
    )
  );
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<Dialog
  open
  portal
  size="wide"
  title={at("console_service_detail")}
  closeLabel={at("close")}
  focusOnOpen={!actionOpen}
  focusKey={`${loading}:${actionOpen}`}
  {onclose}
  class="admin-dialog"
>
  <div class="console-service-detail" aria-busy={loading}>
    {#if failed}<p role="alert">
        {at("console_detail_failed")}
        {readAt
          ? at("services_snapshot_stale", { time: serviceDate(readAt) })
          : at("services_snapshot_unknown")}
      </p>
      {#if !row}<AdminButton onclick={() => load(serviceId)}>{at("refresh")}</AdminButton>{/if}
    {:else if loading}<p role="status">{at("loading")}</p>
    {/if}
    {#if row}
      {@const service = row.service}
      {@const customer = row.customer}
      {#if ownerId === null}
        <p><strong>{at("user_deleted")}</strong> · {at("services_history_title")}</p>
        <p class="admin-muted">{at("services_history_hint")}</p>
      {:else}
        <header>
          <AdminEntityLink
            label={customerLabel(customer)}
            onclick={() => onOpenUserCard(ownerId)}
          />
          <Relationships
            {api}
            {at}
            {routePrefix}
            target={{ kind: "service", id: service.id }}
            disabled={loading || failed}
          />
        </header>
      {/if}
      <div class="actions">
        <ServiceActions
          {api}
          {at}
          {service}
          {routePrefix}
          readonly={ownerId === null}
          banned={customer.is_banned === true}
          disabled={loading || failed}
          onInitialDiagnosticsClose={diagnosticsOnly ? onclose : undefined}
          bind:dialogOpen={actionOpen}
          onrefresh={() => load(serviceId)}
          {ondeletion}
        />
        <AdminButton size="sm" disabled={loading || actionOpen} onclick={() => load(serviceId)}
          >{at("refresh")}</AdminButton
        >
      </div>
      {#key readAt}<ServiceUsageVisual {api} {at} {service} {routePrefix} />{/key}
      <details data-service-technical>
        <summary>{at("links_technical")}</summary>
        <p class="service-id">{at("links_service")} · <span>{service.id}</span></p>
        {#if customer.minishop_id}<p class="service-id">
            {at("links_customer")} · {customer.minishop_id}
          </p>{/if}
        <section aria-label={at("console_connection_details")}>
          <h4>{at("console_connection_details")}</h4>
          <dl>
            <div>
              <dt>{at("console_connection_identity")}</dt>
              <dd>{row.connection?.panel_user_uuid || at("console_unknown")}</dd>
            </div>
            {#each connectionTimes as field}
              {@const value = row.connection?.[field]}
              <div>
                <dt>{at(`console_connection_${field}`)}</dt>
                <dd>{value ? serviceDate(value) : at("console_unknown")}</dd>
              </div>
            {/each}
            <div>
              <dt>{at("console_latest_success")}</dt>
              <dd>
                {service.sync_confirmed_at
                  ? serviceDate(service.sync_confirmed_at)
                  : at("console_unknown")}
              </dd>
            </div>
          </dl>
          {#if row.connection?.last_error}<p role="status">{at("console_connection_error")}</p>{/if}
        </section>
        <section aria-label={at("console_terms_snapshot")}>
          <h4>{at("console_terms_snapshot")}</h4>
          <p class="admin-muted">{at("services_order_history_hint")}</p>
          <dl>
            <div>
              <dt>{at("services_name")}</dt>
              <dd>{row.terms.name}</dd>
            </div>
            <div>
              <dt>{at("services_revision", { revision: service.plan_revision })}</dt>
              <dd>{service.plan_id}</dd>
            </div>
            <div>
              <dt>{at("services_resource_type")}</dt>
              <dd>{at(`services_${row.terms.resource_type}`)}</dd>
            </div>
            <div>
              <dt>{at("services_traffic_rule")}</dt>
              <dd>{at(`services_${row.terms.traffic_rule}`)}</dd>
            </div>
            <div>
              <dt>{at("services_quota")}</dt>
              <dd>{serviceBytes(row.terms.quota_bytes)}</dd>
            </div>
            <div>
              <dt>{at("services_validity_days")}</dt>
              <dd>{row.terms.validity_days}</dd>
            </div>
            <div>
              <dt>{at("services_recorded_price")}</dt>
              <dd>{row.terms.price} {row.terms.currency}</dd>
            </div>
            <div>
              <dt>{at("services_squads")}</dt>
              <dd>{row.terms.squad_uuids?.join(", ") || "—"}</dd>
            </div>
            <div>
              <dt>{at("services_pool")}</dt>
              <dd>{row.terms.resource_pool || "—"}</dd>
            </div>
          </dl>
          {#if row.terms.description}<p>{row.terms.description}</p>{/if}
        </section>
      </details>
      <p class="admin-muted">{at("console_period_scope")}</p>
    {/if}
  </div>
</Dialog>

<style>
  .console-service-detail {
    display: grid;
    gap: 16px;
    min-width: 0;
  }
  h4,
  p,
  dl {
    margin: 0;
  }
  h4 {
    font-size: 14px;
    margin-bottom: 12px;
  }
  summary {
    cursor: pointer;
    color: var(--accent);
  }
  details section,
  .service-id {
    margin-top: 16px;
  }
  .service-id {
    overflow-wrap: anywhere;
    color: var(--admin-muted);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  dt {
    color: var(--admin-muted);
  }
  dd {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
  }
  header,
  .actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  @media (max-width: 560px) {
    dl {
      grid-template-columns: 1fr;
    }
  }
</style>
