<script lang="ts">
  import { tick } from "svelte";
  import { AdminBadge, AdminButton, AdminEntityLink } from "$components/patterns/admin";
  import {
    ArrowRight,
    BadgeCheck,
    Blocks,
    CheckCircle2,
    ChevronRight,
    Info,
    LayoutDashboard,
    CheckCheck,
  } from "$components/ui/icons.js";
  import { serviceDisplayStatus, serviceDate } from "$lib/webapp/independentServices";
  import type { ServiceTranslate, UserService } from "$lib/admin/servicePlans";
  import { customerLabel, type ConsoleService } from "$lib/admin/consoleServices";
  import PlanMeter from "./PlanMeter.svelte";
  let {
    rows,
    at,
    openDetail,
    onOpenUserCard,
  }: {
    rows: ConsoleService[];
    at: ServiceTranslate;
    openDetail: (id: string) => void;
    onOpenUserCard: (id: unknown) => void;
  } = $props();
  let selectedId = $state("");
  let lastCard = $state<HTMLButtonElement>();
  let flow: HTMLElement;
  async function showFlow(id: string, button: HTMLButtonElement) {
    selectedId = id;
    lastCard = button;
    await tick();
    flow.focus({ preventScroll: true });
    flow.scrollIntoView({ block: "nearest" });
  }
  const selected = $derived(rows.find((row) => row.service.id === selectedId) ?? rows[0]);
  const stats = $derived([
    {
      label: at("console_entitled"),
      count: rows.filter((r) => r.service.status === "active").length,
    },
    {
      label: at("console_did_deliver"),
      count: rows.filter(
        ({ service }) =>
          service.status === "active" &&
          service.connection_state === "ready" &&
          service.usage_total_bytes != null &&
          !!service.last_usage_sync_at &&
          !service.sync_pending &&
          !service.sync_error &&
          !service.usage_error
      ).length,
    },
    {
      label: at("console_review"),
      count: rows.filter((r) => needsReview(r.service)).length,
      warning: true,
    },
    {
      label: at("console_exit_pending"),
      count: rows.filter((r) => unverified(r.service)).length,
      warning: true,
    },
  ]);
  function unverified(service: UserService) {
    return (
      service.resource_type === "dedicated" &&
      !service.exit_verified &&
      service.desired_status !== "cancelled" &&
      service.connection_state !== "revoked"
    );
  }
  function needsReview(service: UserService) {
    return Boolean(
      service.sync_pending ||
      service.sync_error ||
      service.cycle_pending ||
      service.usage_error ||
      service.connection_state === "error"
    );
  }
  function delivery(service: UserService) {
    return at(
      ["pending", "ready", "revoked", "error"].includes(service.connection_state)
        ? `console_connection_${service.connection_state}`
        : "console_unknown"
    );
  }
  const stages = $derived.by(() => {
    const service = selected.service;
    return [
      {
        label: at("console_step_entitlement"),
        state: at(`services_status_${service.status}`),
        icon: BadgeCheck,
      },
      {
        label: at("console_step_resources"),
        state: at(`services_${service.resource_type}`),
        icon: Blocks,
      },
      { label: at("console_step_delivery"), state: delivery(service), icon: CheckCheck },
    ];
  });
</script>

<div class="service-stats" data-service-summary>
  <strong><LayoutDashboard size={15} aria-hidden="true" />{at("console_current_set")}</strong>
  {#each stats as stat (stat.label)}<span class:warning={stat.warning}
      >{stat.label} <b>{stat.count}</b></span
    >{/each}
</div>
<div class="service-cards" aria-label={at("console_services")}>
  {#each rows as row (row.service.id)}
    {@const service = row.service}
    {@const customer = customerLabel(row.customer)}
    {@const current = service.id === selected.service.id}
    <article class="service-card" class:current data-service-card={service.id}>
      <header>
        <div>
          {#if row.customer.user_id === null}<span>{at("services_history_title")}</span>
          {:else}<AdminEntityLink
              label={customer}
              compact
              title={row.customer.minishop_id ?? customer}
              onclick={() => onOpenUserCard(row.customer.user_id)}
            />{/if}
          <h3>
            <button
              type="button"
              class="card-select"
              title={service.id}
              aria-pressed={current}
              aria-label={`${at("console_config_flow")} · ${customer} · ${service.name} · ${service.id.slice(-8)}`}
              onclick={(event) => showFlow(service.id, event.currentTarget)}>{service.name}</button
            >
          </h3>
        </div>
        <AdminBadge wrap>{at(`services_${service.resource_type}`)}</AdminBadge>
      </header>
      <PlanMeter {service} {at} />
      {#if service.exit_ip || unverified(service)}
        <div class="card-exit">
          {at("services_exit_ip")}
          {service.exit_ip || at("console_unknown")}
          <AdminBadge wrap variant={service.exit_verified ? "success" : "warning"}
            >{at(service.exit_verified ? "services_verified" : "services_unverified")}</AdminBadge
          >
        </div>
      {/if}
      <footer>
        <div>
          <AdminBadge wrap variant={service.status === "active" ? "success" : "muted"}
            ><CheckCircle2 size={13} aria-hidden="true" />{at("console_step_entitlement")} · {at(
              `services_status_${service.status}`
            )}</AdminBadge
          >
          <AdminBadge
            wrap
            variant={service.connection_state === "error"
              ? "danger"
              : service.connection_state === "pending"
                ? "warning"
                : "muted"}
            ><BadgeCheck size={13} aria-hidden="true" />{at("console_step_delivery")} · {delivery(
              service
            )}</AdminBadge
          >
          {#if service.delete_pending}<AdminBadge wrap variant="warning"
              >{at("services_deleting")}</AdminBadge
            >
          {:else if service.sync_error || service.sync_pending}<AdminBadge wrap variant="warning"
              >{at(
                service.sync_error ? "console_filter_sync_error" : "services_sync_pending"
              )}</AdminBadge
            >{/if}
          {#if serviceDisplayStatus(service) !== service.status}<AdminBadge wrap variant="warning"
              >{at(`services_status_${serviceDisplayStatus(service)}`)}</AdminBadge
            >{/if}
        </div>
        <AdminButton size="sm" variant="ghost" onclick={() => openDetail(service.id)}
          >{at("console_view_service")}<ChevronRight size={15} aria-hidden="true" /></AdminButton
        >
      </footer>
    </article>
  {/each}
</div>
<section
  bind:this={flow}
  tabindex="-1"
  class="config-flow"
  aria-live="polite"
  aria-label={at("console_config_flow")}
>
  <header>
    <h3>
      {customerLabel(selected.customer)} · {selected.service.name} — {at("console_config_flow")}
    </h3>
    <small
      >{at("services_last_sync")} · {selected.service.last_usage_sync_at
        ? serviceDate(selected.service.last_usage_sync_at)
        : at("services_never_synced")}</small
    >
  </header>
  <div class="flow">
    {#each stages as stage, i (stage.label)}
      {#if i}<ArrowRight size={22} aria-hidden="true" />{/if}
      <div class="flow-item">
        <span><stage.icon size={20} aria-hidden="true" /></span>
        <div>
          <small>{i + 1} · {stage.label}</small>
          <strong>{stage.state}</strong>
        </div>
      </div>
    {/each}
  </div>
  <small><Info size={14} aria-hidden="true" /> {at("console_config_explain")}</small>
  {#if selectedId && lastCard?.isConnected && selectedId === selected.service.id}<AdminButton
      size="sm"
      variant="ghost"
      onclick={() => lastCard?.focus()}>{at("console_back_to_service")}</AdminButton
    >{/if}
</section>

<style>
  .service-stats,
  .service-card,
  .config-flow {
    border-radius: 10px;
    border: 1px solid var(--admin-border-strong);
    background: var(--panel);
    padding: 22px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .service-stats,
  .service-stats strong,
  .service-stats span,
  header,
  footer,
  footer > div,
  .card-exit,
  .flow,
  .flow-item,
  small {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }
  .service-stats {
    padding: 11px 18px;
    gap: 8px 20px;
    font-size: 13px;
    color: var(--admin-muted);
  }
  .service-stats strong {
    margin-right: auto;
    color: var(--admin-text);
  }
  .service-stats strong :global(svg) {
    color: var(--accent);
  }
  .service-stats span::before {
    width: 9px;
    height: 9px;
    background: var(--accent);
    content: "";
    border-radius: 50%;
  }
  .service-stats span.warning::before {
    background: var(--warning);
  }
  .service-stats b {
    font-weight: 600;
    color: var(--admin-text);
  }
  .service-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 390px), 1fr));
    gap: 18px;
    min-width: 0;
  }
  .service-card {
    display: flex;
    flex-direction: column;
    position: relative;
    gap: 20px;
    padding: 22px 22px 14px;
  }
  .service-card.current,
  .service-card:has(.card-select:focus-visible) {
    border-color: var(--accent-readable);
    box-shadow: 0 0 0 1px var(--accent-readable);
  }
  .service-card:not(.current):hover {
    border-color: var(--accent);
  }
  header,
  footer {
    justify-content: space-between;
  }
  .service-card header {
    align-items: flex-start;
    flex-wrap: nowrap;
  }
  .service-card header > div {
    min-width: 0;
    display: grid;
    gap: 5px;
  }
  .service-card header :global(.admin-badge) {
    flex-shrink: 0;
    max-width: 45%;
  }
  .service-card :global(.admin-entity-link),
  footer :global(.admin-btn) {
    position: relative;
    z-index: 1;
    width: fit-content;
    font-size: 13px;
  }
  h3,
  .card-select {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font-size: 18px;
    color: var(--admin-text);
    font-weight: 650;
    text-align: left;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .card-select::after {
    content: "";
    position: absolute;
    inset: 0;
    cursor: pointer;
    border-radius: 10px;
  }
  .card-exit,
  small {
    font-size: 12px;
    color: var(--admin-muted);
    line-height: 1.5;
  }
  footer {
    padding-top: 12px;
    margin-top: auto;
    border-top: 1px solid var(--admin-border);
    gap: 8px 4px;
  }
  footer > div {
    flex: 1 1 225px;
  }
  footer :global(.admin-badge) {
    border-radius: 6px;
  }
  footer :global(.admin-btn) {
    color: var(--accent-readable);
    padding-inline: 5px;
    margin-left: auto;
    gap: 4px;
  }
  .config-flow {
    display: grid;
    gap: 18px;
  }
  .flow {
    flex-wrap: nowrap;
    background: var(--panel-2);
    padding: 16px;
    border-radius: 9px;
    gap: 14px;
  }
  .flow-item {
    flex: 1;
    flex-wrap: nowrap;
    padding: 16px;
    border: 1px solid var(--admin-border-strong);
    border-radius: 8px;
    background: var(--panel);
    gap: 14px;
  }
  .flow-item > span {
    flex: 0 0 38px;
    height: 38px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    background: var(--success-soft);
    color: var(--accent-readable);
  }
  .flow-item:nth-of-type(2) > span {
    color: var(--info);
    background: var(--info-soft);
  }
  .flow-item:nth-of-type(3) > span {
    color: var(--muted);
    background: var(--panel-2);
  }
  .flow-item strong {
    display: block;
    font-size: 15px;
    margin-top: 4px;
  }
  @media (min-width: 1320px) {
    .service-cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 900px) {
    .flow {
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
    }
    .flow > :global(svg) {
      transform: rotate(90deg);
      align-self: center;
    }
  }
  @media (max-width: 560px) {
    .service-stats {
      gap: 10px;
      padding: 12px;
    }
    .service-stats strong {
      width: 100%;
    }
    .service-card,
    .config-flow {
      padding: 15px;
      gap: 14px;
    }
    .service-card h3,
    .card-select,
    .config-flow h3 {
      font-size: 16px;
    }
    footer :global(.admin-btn) {
      min-height: 42px;
    }
  }
</style>
