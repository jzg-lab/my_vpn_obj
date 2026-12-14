<script lang="ts">
  import { onDestroy } from "svelte";
  import {
    AdminBadge,
    AdminButton,
    AdminEntityLink,
    AdminTable,
  } from "$components/patterns/admin/index.js";
  import type { components } from "$lib/api/openapi.generated";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { CatalogResource } from "$lib/admin/consoleResources";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";

  type Preview = components["schemas"]["ConsoleResourcePreviewOut"];
  let {
    api,
    resource,
    at,
    serviceHref,
    onOpenService,
    preview = $bindable(null),
  }: {
    api: ApiClient["api"];
    resource: CatalogResource;
    at: ConsoleNodesTranslate;
    serviceHref: (id: string) => string;
    onOpenService: (id: string) => void;
    preview?: Preview | null;
  } = $props();
  let loading = $state(false);
  let failed = $state(false);
  let controller: AbortController | null = null;
  let request = 0;
  const groupId = $derived(resource.id);
  const services = $derived.by(() => {
    if (!preview) return [];
    const seen = new Set<string>();
    return preview.direct.services.filter((service) => {
      if (
        !service.configured_group_ids.includes(groupId) &&
        !service.observed_group_ids.includes(groupId)
      )
        return false;
      if (seen.has(service.service_id)) return false;
      seen.add(service.service_id);
      return true;
    });
  });
  const count = $derived(preview?.coverage === "complete" ? services.length : null);
  const complete = $derived(preview?.coverage === "complete");
  function groupChange() {
    return {
      change: {
        operation: "group_inbounds" as const,
        target_id: resource.id,
        inbound_ids: [...resource.inbound_ids],
        name: null,
      },
    };
  }
  async function load() {
    const token = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    failed = false;
    preview = null;
    try {
      const result = unwrap(
        await api("/admin/console/resources/preview", {
          method: "POST",
          body: JSON.stringify(groupChange()),
          signal: controller.signal,
        })
      );
      if (token !== request) return;
      if (result.change.operation !== "group_inbounds" || result.change.target_id !== groupId)
        throw new Error("resource_preview_target_mismatch");
      preview = result;
    } catch {
      if (token === request) failed = true;
    } finally {
      if (token === request) loading = false;
    }
  }
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<section class="group-services" aria-label={at("console_group_services_title")}>
  <div class="group-services-heading">
    <div>
      <h4>{at("console_group_services_title")}</h4>
      <p>{at("console_group_services_scope")}</p>
    </div>
    <AdminButton onclick={load} disabled={loading}>
      {at(loading ? "loading" : "console_group_services_load")}
    </AdminButton>
  </div>
  {#if failed}<p role="alert">{at("console_group_services_failed")}</p>
  {:else if !preview}<p>{at("console_group_services_not_loaded")}</p>
  {:else}
    <div class="group-services-summary" role="status">
      <AdminBadge variant={complete ? "muted" : "warning"}>
        {at("console_group_services_count")}: {count ?? at("console_unknown")}
      </AdminBadge>
    </div>
    {#if !complete}<p class="partial" role="status">{at("console_group_services_partial")}</p>{/if}
    {#if services.length}
      <AdminTable>
        <thead
          ><tr
            ><th>{at("services_name")}</th><th>{at("console_customer")}</th><th
              >{at("console_group_services_state")}</th
            ></tr
          ></thead
        >
        <tbody
          >{#each services as service (service.service_id)}
            <tr>
              <td data-label={at("services_name")}>
                <a
                  href={serviceHref(service.service_id)}
                  data-group-service-id={service.service_id}
                  onclick={(event) => {
                    if (
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    onOpenService(service.service_id);
                  }}><AdminEntityLink kind="code" label={service.name} /></a
                >
              </td>
              <td data-label={at("console_customer")}>{service.customer_id}</td>
              <td data-label={at("console_group_services_state")}
                >{service.connection_state
                  ? at(`console_connection_${service.connection_state}`)
                  : at("console_unknown")}</td
              >
            </tr>
          {/each}</tbody
        >
      </AdminTable>
    {:else if complete}<p>{at("console_group_services_empty")}</p>{/if}
  {/if}
</section>

<style>
  .group-services {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin-block: 18px;
  }
  .group-services-heading,
  .group-services-summary {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  .group-services-heading > div {
    flex: 1 1 220px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 560px) {
    .group-services-heading {
      flex-direction: column;
      align-items: stretch;
    }
    .group-services-heading > div {
      flex: none;
    }
    .group-services-heading :global(.admin-btn) {
      min-height: 40px;
      height: auto;
      padding-block: 8px;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
  .partial {
    margin: 0;
  }
  h4,
  p {
    margin: 0;
  }
</style>
