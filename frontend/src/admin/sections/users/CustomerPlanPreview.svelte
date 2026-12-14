<script lang="ts">
  import { getContext, tick } from "svelte";
  import { Info } from "$components/ui/icons.js";
  import { getUsersStore, getAdminApi } from "$lib/admin/context";
  import { builtApiPath, unwrap } from "$lib/webapp/publicApi";
  import { serviceDisplayStatus } from "$lib/webapp/independentServices";
  import { serviceChangeActions } from "$lib/admin/serviceChanges";
  import type { ServiceTranslate, UserService } from "$lib/admin/servicePlans";
  import { AdminButton, AdminBadge } from "$components/patterns/admin";
  import { ADMIN_COMPOSITION, type AdminCompositionContext } from "../compositionContext";
  import PlanMeter from "../services/PlanMeter.svelte";
  import ServiceChangeDialog from "../services/ServiceChangeDialog.svelte";
  import ConsoleServiceDetail from "../services/ConsoleServiceDetail.svelte";

  let {
    at,
    userId,
    name,
    banned,
    onOpenUserCard,
    onrefresh,
  }: {
    at: ServiceTranslate;
    userId: number;
    name: string;
    banned: boolean;
    onOpenUserCard: (id: unknown) => void;
    onrefresh: () => void;
  } = $props();
  const api = getAdminApi();
  const usersStore = getUsersStore();
  const context = getContext<AdminCompositionContext>(ADMIN_COMPOSITION);
  const size = 2;
  let services = $state<UserService[]>([]);
  let loading = $state(true);
  let total = $state<number>();
  let failed = $state(false);
  let renewable = $state(false);
  let page = $state(0);
  let revision = $state(0);
  let opened = $state("");
  let change = $state<UserService | null>(null);
  $effect(() => {
    if (usersStore.openedUser) return;
    const id = userId;
    const index = page;
    void revision;
    const controller = new AbortController();
    loading = true;
    failed = false;
    services = [];
    total = undefined;
    renewable = false;
    const params = new URLSearchParams({
      user_id: String(id),
      page: String(index),
      page_size: String(size),
      sort: "expires_asc",
      status: "all",
    });
    async function load() {
      try {
        const response = unwrap(
          await api(
            builtApiPath<"/api/admin/console/services">(`/admin/console/services?${params}`),
            { signal: controller.signal }
          )
        );
        if (controller.signal.aborted) return;
        if (
          response.services.some((row) => row.service.user_id !== id || row.customer.user_id !== id)
        ) {
          failed = true;
          return;
        }
        if (index > 0 && index * size >= response.total) {
          page = 0;
          return;
        }
        total = response.total;
        renewable = response.services.every((row) => row.customer.is_banned === false);
        services = response.services.map((row) => row.service);
      } catch {
        if (!controller.signal.aborted) failed = true;
      } finally {
        if (!controller.signal.aborted) loading = false;
      }
    }
    void load();
    return () => controller.abort();
  });
  let trigger: HTMLElement | null = null;
  async function closeChange(saved = false) {
    change = null;
    opened = "";
    if (saved) {
      revision++;
      onrefresh();
    }
    await tick();
    if (trigger?.isConnected) trigger.focus();
  }
</script>

<aside
  class="plan-preview"
  aria-label={at("console_preview")}
  data-preview-user={userId}
  aria-busy={loading}
>
  <header>
    <h3>{name}</h3>
    {#if total !== undefined}<AdminBadge wrap
        >{at("console_service_qty", { count: total })}</AdminBadge
      >{/if}
  </header>
  <p class="notice"><Info size={15} aria-hidden="true" />{at("console_preview_help")}</p>
  {#if loading}<p role="status">{at("loading")}</p>
  {:else if failed}<p role="alert">{at("services_load_failed")}</p>
    <AdminButton size="sm" onclick={() => revision++}>{at("refresh")}</AdminButton>
  {:else if !services.length}<p>{at("console_no_services")}</p>
  {:else}
    {#each services as service (service.id)}
      <article data-preview-service={service.id}>
        <header>
          <h4 title={service.id}>{service.name}</h4>
          <AdminBadge
            wrap
            variant={serviceDisplayStatus(service) === "active" ? "success" : "muted"}
            >{at(`services_status_${serviceDisplayStatus(service)}`)}</AdminBadge
          >
        </header>
        <PlanMeter {service} {at} compact />
        {#if service.exit_ip}
          <p>
            {service.exit_ip} · {at(
              service.exit_verified ? "services_verified" : "services_unverified"
            )}
          </p>
        {/if}
        {#if service.sync_error || service.sync_pending}<p>
            {at(service.sync_error ? "console_filter_sync_error" : "services_sync_pending")}
          </p>{/if}
        <footer>
          <AdminButton
            size="sm"
            onclick={(event: MouseEvent) => {
              if (event.currentTarget instanceof HTMLElement) trigger = event.currentTarget;
              opened = service.id;
            }}>{at("console_view_service")}</AdminButton
          >
          {#if !banned && renewable && serviceChangeActions(service).includes("renew")}
            <AdminButton
              size="sm"
              variant="primary"
              onclick={(event: MouseEvent) => {
                if (event.currentTarget instanceof HTMLElement) trigger = event.currentTarget;
                change = service;
              }}>{at("console_short_renew")}</AdminButton
            >
          {/if}
        </footer>
      </article>
    {/each}
    {#if total && total > size}
      <nav aria-label={at("console_preview")}>
        <AdminButton size="sm" disabled={page === 0} onclick={() => page--}
          >{at("services_previous")}</AdminButton
        >
        <span>{page + 1} / {Math.ceil(total / size)}</span>
        <AdminButton size="sm" disabled={(page + 1) * size >= total} onclick={() => page++}
          >{at("services_next")}</AdminButton
        >
      </nav>
    {/if}
  {/if}
  <div class="legend">
    <strong>{at("console_step_entitlement")} / {at("console_step_delivery")}</strong>
    <p>{at("console_config_explain")}</p>
  </div>
</aside>
{#if opened}
  <ConsoleServiceDetail
    {api}
    {at}
    serviceId={opened}
    routePrefix={context.routePrefix}
    {onOpenUserCard}
    onclose={() => closeChange(true)}
  />
{:else if change && !banned && renewable}
  <ServiceChangeDialog
    {api}
    {at}
    service={change}
    onclose={() => closeChange()}
    onsaved={() => closeChange(true)}
  />
{/if}

<style>
  .plan-preview {
    background: var(--panel);
    border: 1px solid var(--admin-border-strong);
    border-radius: 10px;
    display: grid;
    gap: 16px;
    padding: 20px;
    min-width: 0;
    overflow-wrap: anywhere;
    align-content: start;
  }
  header,
  footer,
  nav,
  .notice {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  h3,
  h4,
  p {
    margin: 0;
  }
  h3,
  h4 {
    font-weight: 650;
    line-height: 1.4;
    font-size: 17px;
  }
  h4 {
    font-size: 15px;
  }
  header h3,
  header h4 {
    flex: 1 1 96px;
    min-width: 0;
  }
  p,
  nav,
  .legend {
    font-size: 12px;
    line-height: 1.6;
    color: var(--admin-muted);
  }
  .notice {
    justify-content: flex-start;
    flex-wrap: nowrap;
    background: var(--panel-2);
    padding: 7px 10px;
    border-radius: 7px;
  }
  .notice :global(svg) {
    flex-shrink: 0;
  }
  article {
    display: grid;
    gap: 14px;
    padding: 16px;
    border: 1px solid var(--admin-border-strong);
    background: var(--panel-2);
    border-radius: 9px;
    min-width: 0;
  }
  footer,
  .legend {
    border-top: 1px solid var(--admin-border-strong);
    padding-top: 12px;
    justify-content: flex-end;
  }
  .legend strong {
    color: var(--admin-text);
    font-weight: 550;
  }
  .legend p {
    margin-top: 4px;
  }
  @media (max-width: 1200px) {
    .plan-preview {
      padding: 14px;
      gap: 12px;
    }
    article {
      padding: 12px;
    }
  }
  @media (max-width: 720px) {
    .plan-preview :global(.admin-btn) {
      min-height: 42px;
    }
  }
</style>
