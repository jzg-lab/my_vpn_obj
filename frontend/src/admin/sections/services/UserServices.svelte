<script lang="ts">
  import Relationships from "../Relationships.svelte";
  import { onDestroy, untrack } from "svelte";
  import { serviceDate as date } from "$lib/webapp/independentServices";
  import ServiceUsageSummary from "./ServiceUsageSummary.svelte";
  import ServiceActions from "./ServiceActions.svelte";
  import CustomerServiceUsage from "./CustomerServiceUsage.svelte";
  import ConsoleServiceResources from "../nodes/ConsoleServiceResources.svelte";
  import ServiceActivationAction from "./ServiceActivationAction.svelte";
  import { getAdminApi, getUsersStore } from "$lib/admin/context.js";
  import {
    AdminButton,
    AdminEmptyState,
    AdminEntityLink,
    AdminListToolbar,
    AdminPagination,
  } from "$components/patterns/admin/index.js";
  import {
    readServicesRoute,
    refreshPendingDeletion,
    servicesRouteUrl,
  } from "$lib/admin/consoleServices";
  import { builtApiPath, unwrap } from "$lib/webapp/publicApi.js";
  import { isTemporaryServiceReadFailure } from "$lib/webapp/serviceReadFailure";
  import { type UserService, type ServiceTranslate } from "$lib/admin/servicePlans.js";
  let {
    at,
    userId,
    banned = false,
    routePrefix = "",
    customerName = "",
  }: {
    at: ServiceTranslate;
    userId: number | null;
    banned?: boolean;
    routePrefix?: string;
    customerName?: string;
  } = $props();
  const api = getAdminApi();
  const users = getUsersStore();
  function changed() {
    if (userId !== null) {
      users.invalidateUsersQueries(userId);
      void users.loadUsers({ refresh: true, background: true });
    }
    return load(page, userId);
  }
  function openService(serviceId: string) {
    const route = { ...readServicesRoute(""), serviceId, userId: String(userId) };
    window.history.pushState(null, "", servicesRouteUrl(window.location.href, route, routePrefix));
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  let services = $state<UserService[]>([]);
  let total = $state<number | undefined>();
  let page = $state(0);
  let loading = $state(true);
  let failed = $state(false);
  let readAt = $state("");
  let scope = "";
  let relationsOpened = $state(false);
  let usageOpen = $state(false);
  let controller: AbortController | null = null;
  let request = 0;
  const owner = $derived(userId);
  const loadScope = $derived(JSON.stringify([owner, page, banned]));
  async function load(currentPage: number, owner: number | null) {
    const id = ++request;
    controller?.abort();
    controller = new AbortController();
    loading = true;
    failed = false;
    const nextScope = JSON.stringify([owner, currentPage, banned]);
    if (scope !== nextScope) {
      scope = nextScope;
      relationsOpened = false;
      services = [];
      total = undefined;
      readAt = "";
    }
    try {
      const result = unwrap(
        await api(
          builtApiPath<"/api/admin/services">(
            `/admin/services?${owner === null ? "deleted=true" : `user_id=${owner}`}&limit=25&offset=${currentPage * 25}`
          ),
          { signal: controller.signal }
        )
      );
      if (id === request) {
        services = result.services;
        if (currentPage > 0 && currentPage * 25 >= result.total) {
          page = Math.max(0, Math.ceil(result.total / 25) - 1);
          return;
        }
        total = result.total;
        readAt = new Date().toISOString();
      }
    } catch (error) {
      if (id === request) {
        failed = true;
        if (!isTemporaryServiceReadFailure(error)) {
          services = [];
          total = undefined;
          readAt = "";
        }
      }
    } finally {
      if (id === request) loading = false;
    }
  }
  $effect(() => {
    void owner;
    page = 0;
    total = undefined;
  });
  $effect(() => {
    void loadScope;
    untrack(() => void load(page, owner));
  });
  $effect(() =>
    refreshPendingDeletion(
      !loading && !failed && services.some((row) => row.delete_pending),
      changed
    )
  );
  onDestroy(() => {
    request++;
    controller?.abort();
  });
</script>

<section
  class="user-services"
  aria-label={at(userId === null ? "services_history_title" : "services_title")}
  aria-busy={loading}
>
  {#if userId === null}<p>{at("services_history_hint")}</p>{:else}<h3>
      {at("services_title")}
    </h3>{/if}
  <AdminListToolbar {total} totalLabel={at("services_count")}>
    {#snippet actions()}<AdminButton disabled={loading} onclick={() => load(page, userId)}
        >{at("refresh")}</AdminButton
      >{#if userId !== null}{#key userId}<ServiceActivationAction
            {api}
            {at}
            {userId}
            {banned}
            disabled={loading || failed}
            onrefresh={changed}
            oncreated={() => {
              if (page === 0) void changed();
              else page = 0;
            }}
          />{/key}{/if}{/snippet}
  </AdminListToolbar>
  {#if failed}<p role="alert">
      {at("services_load_failed")}
      {readAt
        ? at("services_snapshot_stale", { time: date(readAt) })
        : at("services_snapshot_unknown")}
    </p>{:else if loading}<p role="status">
      {at("loading")}
    </p>{/if}
  {#if readAt && !services.length}<AdminEmptyState tone="card"
      >{at(userId === null ? "services_no_history" : "services_no_services")}</AdminEmptyState
    >{:else if services.length}
    <div class="customer-service-summaries">
      {#each services as service (service.id)}
        <article data-service-id={service.id}>
          <ServiceUsageSummary {service} {at}>
            <ServiceActions
              {api}
              {at}
              {service}
              {routePrefix}
              {banned}
              disabled={loading || failed}
              readonly={userId === null}
              onOpenDetail={userId === null ? undefined : () => openService(service.id)}
              onrefresh={changed}
              ondeletion={(deleted) => {
                if (deleted) services = services.filter((row) => row.id !== service.id);
                void changed();
              }}
            />
          </ServiceUsageSummary>
        </article>
      {/each}
    </div>
    {#if userId !== null}
      <Relationships {api} {at} {routePrefix} target={{ kind: "customer", id: String(userId) }} />
      <details class="customer-relations" data-customer-usage bind:open={usageOpen}>
        <summary>{at("console_customer_usage")}</summary>
        {#if usageOpen}<CustomerServiceUsage {services} {api} {at} />{/if}
      </details>
      <details
        class="customer-relations"
        aria-label={at("console_customer_relations")}
        ontoggle={(event) => {
          if (event.currentTarget.open) relationsOpened = true;
        }}
        data-customer-relations
      >
        <summary>{at("console_customer_relations")}</summary>
        <p>{at("console_nodes_resource_scope")}</p>
        {#if relationsOpened}<div class="customer-flow">
            <div class="customer-identity">
              <small>{at("console_customer")}</small><AdminEntityLink
                label={customerName || String(userId)}
                idText={String(userId)}
              />
            </div>
            <div class="service-branches">
              {#each services as service (service.id)}
                <div class="service-branch">
                  <ConsoleServiceResources
                    {api}
                    {at}
                    serviceId={service.id}
                    {service}
                    {routePrefix}
                    onOpenService={openService}
                  />
                </div>
              {/each}
            </div>
          </div>
        {/if}
        <p>{at("console_customer_relations_scope")}</p>
      </details>
    {/if}
  {/if}
  {#if total !== undefined}<AdminPagination
      {page}
      pageCount={Math.ceil(total / 25)}
      {total}
      disabled={loading || failed}
      onPageChange={(value) => {
        page = value;
      }}
      prevLabel={at("services_previous")}
      nextLabel={at("services_next")}
      pageLabel={at("services_page")}
      ofLabel={at("services_of")}
      totalLabel={at("services_count")}
      jumpLabel={at("services_page")}
      jumpAriaLabel={at("services_go_page")}
      goLabel={at("services_go_page")}
    />{/if}
</section>

<style>
  .customer-relations {
    min-width: 0;
    padding: 8px 20px;
    border: 1px solid var(--admin-border);
    border-radius: 14px;
    background: var(--admin-surface);
  }
  .customer-relations[open] {
    display: grid;
    gap: 16px;
    padding-bottom: 20px;
  }
  .customer-relations > summary {
    font-weight: 600;
  }
  .customer-relations p {
    color: var(--admin-muted);
    font-size: 12px;
    line-height: 1.6;
  }
  .customer-flow {
    display: grid;
    grid-template-columns: minmax(140px, 0.7fr) minmax(0, 2fr);
    align-items: center;
    gap: 24px;
  }
  .customer-identity {
    display: grid;
    gap: 12px;
    padding: 18px;
    min-width: 0;
    border: 1px solid color-mix(in srgb, var(--accent) 50%, var(--admin-border));
    border-radius: 12px;
    background: color-mix(in srgb, var(--accent) 8%, var(--admin-surface));
    position: relative;
  }
  .customer-identity::after {
    content: "";
    position: absolute;
    left: 100%;
    top: 50%;
    width: 24px;
    height: 2px;
    background: var(--accent);
  }
  .service-branches {
    display: grid;
    gap: 24px;
    border-left: 2px solid var(--accent);
    padding-left: 20px;
    min-width: 0;
  }
  .service-branch {
    position: relative;
    min-width: 0;
  }
  .service-branch::before {
    content: "";
    position: absolute;
    right: 100%;
    top: 48px;
    width: 22px;
    height: 2px;
    background: var(--accent);
  }
  @media (max-width: 760px) {
    .customer-flow {
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
    }
    .customer-identity::after {
      top: 100%;
      left: 20px;
      width: 2px;
      height: 20px;
    }
    .service-branches {
      margin-left: 20px;
      padding-left: 16px;
    }
    .service-branch::before {
      width: 18px;
    }
  }
  summary {
    cursor: pointer;
    padding: 12px 0;
  }
  .user-services {
    display: grid;
    gap: 16px;
    margin-bottom: 24px;
  }
  h3,
  p {
    margin: 0;
  }
  .customer-service-summaries {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
    align-items: start;
    gap: 16px;
    min-width: 0;
  }
  article {
    min-width: 0;
  }
  small {
    display: block;
    color: var(--admin-muted);
    overflow-wrap: anywhere;
  }
</style>
