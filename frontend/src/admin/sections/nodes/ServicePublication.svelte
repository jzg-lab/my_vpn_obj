<script lang="ts">
  import { onDestroy } from "svelte";
  import { AdminButton, AdminBadge, AdminTable } from "$components/patterns/admin";
  import { builtApiPath, unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { resourcesRouteUrl } from "$lib/admin/consoleResources";
  import type {
    ConsoleServiceResources,
    ConsoleNodesTranslate,
  } from "$lib/admin/consoleNodesTypes";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { serviceBytes, type UserService } from "$lib/admin/servicePlans";
  import { consoleServiceErrorKey, consoleServiceLabel } from "$lib/admin/consoleServiceOperations";
  import { servicePublication } from "$lib/admin/resourceRelations";
  import {
    groupComparison,
    comparePublication,
    type PublicationReport,
  } from "$lib/admin/servicePublication";
  import ServiceDiagnosticsDialog from "../services/ServiceDiagnosticsDialog.svelte";
  let {
    resources,
    api,
    at,
    routePrefix,
    service,
  }: {
    resources: ConsoleServiceResources;
    api: ApiClient["api"];
    at: ConsoleNodesTranslate;
    routePrefix: string;
    service?: UserService;
  } = $props();
  let report = $state<PublicationReport>();
  let diagnostics = $state(false);
  const canReview = $derived(
    service &&
      report &&
      service.id === report.service_id &&
      service.revision === report.service_revision
  );

  let loading = $state(false);
  let failed = $state(false);
  const controller = new AbortController();
  onDestroy(() => controller.abort());
  const result = $derived(
    report && servicePublication(report.catalog, report.configured_group_ids)
  );
  const groups = $derived(report ? groupComparison(report) : []);
  const lines = $derived(report ? comparePublication(report) : []);
  async function load() {
    if (loading) return;
    loading = true;
    failed = false;
    report = undefined;
    try {
      const value = unwrap(
        await api(
          builtApiPath<"/api/admin/console/services/{service_id}/publication">(
            "/admin/console/services/" + encodeURIComponent(resources.service_id) + "/publication"
          ),
          { signal: controller.signal }
        )
      );
      if (value.service_id !== resources.service_id || !value.catalog || !value.subscription)
        throw new Error("publication_unavailable");
      report = value;
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }
  function link(id: string, kind: "host" | "group" = "host") {
    return resourcesRouteUrl(window.location.href, { kind, resourceId: id, query: "" }, routePrefix)
      .href;
  }
  const mark = (value: boolean | null) =>
    at(value === null ? "console_unknown" : value ? "yes" : "no");
</script>

<details
  class="publication"
  ontoggle={(event) => {
    if (event.currentTarget.open && !report) void load();
  }}
>
  <summary>{at("publish_service")}</summary>
  {#if loading}<p role="status">{at("loading")}</p>
  {:else if failed}<p role="alert">{at("console_catalog_load_failed")}</p>
  {:else if report}
    {@const sub = report.subscription}
    <div class="report">
      <div class="heading">
        <strong>{report.plan_name ?? at("console_unknown")}</strong>
        <AdminBadge wrap variant={report.status === "active" ? "success" : "warning"}
          >{at(consoleServiceLabel("status", report.status))}</AdminBadge
        >
        <AdminBadge wrap variant={report.identity === "confirmed" ? "muted" : "warning"}
          >{at(`pub_identity_${report.identity}`)}</AdminBadge
        >
      </div>
      <p>
        {at("console_resource_observed_at")} · {serviceDate(report.observed_at)} · {at(
          "pub_timezone"
        )}
      </p>
      <p>
        {at("pub_revisions", {
          purchase: report.purchase_revision,
          current: report.plan_revision ?? at("console_unknown"),
        })}
      </p>
      <p>{at("services_expires")} · {serviceDate(report.expires_at)}</p>
      {#if report.status !== "active"}<p>{at("pub_ineligible")}</p>{/if}
      {#if report.resource_type === "dedicated"}<p>{at("pub_dedicated")}</p>{/if}
      {#if groups.length}
        <AdminTable layout="fixed">
          <thead
            ><tr
              >{#each ["console_nodes_groups", "pub_plan", "pub_local", "pub_granted"] as key}<th
                  >{at(key)}</th
                >{/each}</tr
            ></thead
          >
          <tbody>
            {#each groups as row (row.id)}
              <tr>
                <td data-label={at("console_nodes_groups")}
                  ><a href={link(row.id, "group")} onclick={navigateConsoleLink}
                    >{row.name ?? at("console_unknown")} · …{row.id.slice(-8)}</a
                  ></td
                >
                <td data-label={at("pub_plan")}
                  >{report.resource_type === "dedicated" ? "—" : mark(row.template)}</td
                >
                <td data-label={at("pub_local")}>{mark(row.saved)}</td>
                <td data-label={at("pub_granted")}>{mark(row.granted)}</td>
              </tr>
            {/each}
          </tbody>
        </AdminTable>
      {:else}<p>{at("console_nodes_no_known_groups")}</p>{/if}
      {#if groups.some((row) => row.planMismatch)}<p role="status">
          {at("pub_template_drift")}
        </p>{/if}
      {#if groups.some((row) => row.scopeMismatch)}<p role="status">{at("pub_scope_drift")}</p>
      {:else if report.terms_match === false}<p>{at("pub_terms_drift")}</p>{/if}
      <p>
        {at("console_ops_remote_status")} · {at(
          consoleServiceLabel("remoteStatus", report.remote_status)
        )} · {at("console_ops_terms_match")} · {mark(report.terms_match)}
      </p>
      {#if report.sync_pending}<p>{at("services_sync_pending")}</p>{/if}
      {#if report.sync_error}<p>
          {at("console_filter_sync_error")} · {at(consoleServiceErrorKey(report.sync_error))}
        </p>{/if}
      <p>
        {at("pub_sync")} · {report.sync_confirmed_at
          ? serviceDate(report.sync_confirmed_at)
          : at("console_unknown")}
      </p>
      <strong
        >{result
          ? at("publish_visible", { count: result.visible.length })
          : at("console_rel_partial")}</strong
      >
      <div class="heading">
        <AdminBadge wrap variant={sub.availability === "available" ? "muted" : "warning"}
          >{at(`pub_read_${sub.availability}`, {
            count: sub.total ?? at("console_unknown"),
            matched: sub.matched_host_ids?.length ?? at("console_unknown"),
          })}</AdminBadge
        >
        {#if sub.observed_at}<span>{serviceDate(sub.observed_at)}</span>{/if}
      </div>
      {#if sub.unclassified || sub.duplicates}<p>
          {at("pub_unknown_count", { unknown: sub.unclassified, duplicates: sub.duplicates })}
        </p>{/if}
      {#each lines as line (line.id)}
        <div class="heading" data-line-state={line.reason}>
          <a href={link(line.id)} onclick={navigateConsoleLink}
            >{line.name ?? at("console_unknown")} · …{line.id.slice(-8)}</a
          >
          <AdminBadge
            wrap
            variant={line.reason === "returned" || line.reason === "unknown" ? "muted" : "warning"}
            >{at(`pub_line_${line.reason}`)}</AdminBadge
          >
          {#if line.nodeWarning}<AdminBadge wrap variant="warning"
              >{at(line.nodeWarning)}</AdminBadge
            >{/if}
        </div>
      {/each}
      {#each result?.omitted ?? [] as item (item.host.id)}
        {#if !lines.some((row) => row.id === item.host.id)}
          <div class="heading">
            <a href={link(item.host.id)} onclick={navigateConsoleLink}
              >{item.host.name} · …{item.host.id.slice(-8)}</a
            ><AdminBadge wrap variant="warning">{at(item.reason)}</AdminBadge>
          </div>
        {/if}
      {/each}
      {#each result?.empty ?? [] as tag}<p>{tag} · {at("publish_absent")}</p>{/each}
      <p>
        {at("pub_usage")} · {report.last_usage_sync_at
          ? serviceBytes(report.used_bytes)
          : at("console_unknown")} / {serviceBytes(report.quota_bytes)} · {report.last_usage_sync_at
          ? serviceDate(report.last_usage_sync_at)
          : at("services_never_synced")}
      </p>
      <p class="admin-muted">{at("pub_limits")}</p>
    </div>
  {/if}
  <div class="heading">
    <AdminButton disabled={loading} onclick={load}>{at("refresh")}</AdminButton>
    {#if canReview}
      <AdminButton onclick={() => (diagnostics = true)}>{at("pub_review_operations")}</AdminButton>
    {/if}
  </div>
</details>
{#if diagnostics && canReview && service}<ServiceDiagnosticsDialog
    {api}
    {at}
    {service}
    readonly={service.user_id === null}
    onclose={() => {
      diagnostics = false;
      void load();
    }}
  />{/if}

<style>
  .publication {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  summary {
    cursor: pointer;
    padding-block: 8px;
    font-weight: 600;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .report {
    display: grid;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr);
    padding-block: 12px;
  }
  p {
    margin: 0;
  }
  a {
    color: var(--accent);
  }
  td {
    overflow-wrap: anywhere;
  }
</style>
