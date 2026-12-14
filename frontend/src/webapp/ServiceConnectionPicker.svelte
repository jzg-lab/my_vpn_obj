<script lang="ts">
  import { tick } from "svelte";
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import Button from "$components/ui/button.svelte";
  import { ArrowRight, CalendarDays, CheckCircle2, Repeat2 } from "$components/ui/icons.js";
  import { serviceBytes } from "$lib/admin/servicePlans.js";
  import { serviceDate, serviceUsage, type UserService } from "$lib/webapp/independentServices.js";
  import type { Translate } from "$lib/webapp/types.js";

  let {
    t,
    services,
    total,
    selected,
    loading,
    onselect,
  }: {
    t: Translate;
    services: UserService[];
    total: number;
    selected?: UserService;
    loading: boolean;
    onselect: (id: string) => void;
  } = $props();

  let picker = $state<HTMLElement>();
  function label(service: UserService) {
    const duplicate = services.some(
      (other) => other.id !== service.id && other.name.trim() === service.name.trim()
    );
    return duplicate ? `${service.name} · #${service.id.slice(-8)}` : service.name;
  }

  async function choose(id: string) {
    const previous = selected?.id;
    onselect(id);
    await tick();
    if (!picker) return;
    const target = id
      ? picker.querySelector<HTMLElement>(".selected-plan")
      : Array.from(picker.querySelectorAll<HTMLButtonElement>("[data-plan-choice]")).find(
          (button) => button.dataset.planChoice === previous
        );
    target?.focus({ preventScroll: true });
    (target ?? picker).scrollIntoView({ block: "nearest" });
  }
</script>

<div class="connection-plans" bind:this={picker}>
  {#if selected}
    <div class="selected-plan" tabindex="-1">
      <CheckCircle2 size={20} />
      <strong>{label(selected)}</strong>
      {#if total > 1}
        <Button disabled={loading} variant="ghost" size="sm" onclick={() => choose("")}>
          <Repeat2 size={16} />{t("wa_services_switch_plan")}
        </Button>
      {/if}
    </div>
  {:else}
    <h2>{t("wa_services_select_connection")}</h2>
    <p>{t("wa_services_choose_hint")}</p>
    <div class="choices">
      {#each services as service (service.id)}
        {@const usage = serviceUsage(service)}
        {@const confirmed = !service.usage_error && !service.cycle_pending}
        {@const percent = confirmed ? usage.percent : null}
        <Button
          class="plan-choice"
          variant="ghost"
          disabled={loading}
          data-plan-choice={service.id}
          onclick={() => choose(service.id)}
        >
          <span class="choice-head">
            <strong>{label(service)}</strong>
            <span class="kind">{t(`wa_services_rule_${service.traffic_rule}`)}</span>
          </span>
          <span class="choice-usage">
            <UsageRing
              {percent}
              size={68}
              caption={percent === null ? "" : t("wa_services_usage_percent")}
              secondary={service.traffic_rule === "total"}
              ariaLabel={t("wa_services_usage_percent") +
                " " +
                (percent === null ? t("wa_services_usage_unknown") : percent.toFixed(1) + "%")}
              unknownLabel="—"
            />
            <span class="choice-amount">
              <span>{t("wa_services_remaining")}</span>
              <strong>
                {confirmed && usage.remaining !== null
                  ? serviceBytes(usage.remaining)
                  : t("wa_services_usage_unknown")}
              </strong>
            </span>
          </span>
          <span class="choice-date">
            <CalendarDays size={15} />{t("wa_services_expires")}
            {serviceDate(service.expires_at)}
          </span>
          <span class="choose-action">{t("wa_services_choose_plan")}<ArrowRight size={17} /></span>
        </Button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .connection-plans {
    min-width: 0;
    overflow-wrap: anywhere;
    margin-block: 6px 14px;
  }
  h2,
  p {
    margin: 0;
  }
  h2 {
    font-size: 18px;
    line-height: 1.45;
    font-weight: 600;
  }
  p {
    color: var(--muted);
    margin-top: 5px;
    font-size: 14px;
    line-height: 1.6;
  }
  .choices {
    display: grid;
    gap: 16px;
    margin-top: 18px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 265px), 1fr));
  }
  .choices :global(.plan-choice) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr auto auto auto;
    gap: 13px;
    padding: 18px 20px 0;
    justify-content: stretch;
    align-items: start;
    text-align: start;
    max-width: 560px;
    min-width: 0;
    height: auto;
    color: var(--text);
    border: 1px solid var(--border);
    background: var(--panel);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-soft);
    font-size: 13px;
    line-height: 1.45;
    font-weight: 400;
    white-space: normal;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
  }
  .choices :global(.plan-choice:is(:focus-visible, :hover):not(:disabled)) {
    border-color: var(--accent);
    background: var(--panel);
    box-shadow: 0 3px 12px rgb(11 116 111 / 10%);
  }
  .choice-head,
  .choice-usage,
  .choice-date,
  .choose-action,
  .selected-plan {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .choice-head,
  .choose-action {
    justify-content: space-between;
  }
  strong {
    font-weight: 600;
    font-size: 16px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .kind {
    flex: 0 0 auto;
    max-width: 46%;
    background: var(--info-soft);
    color: var(--info-text);
    border-radius: 5px;
    padding: 3px 7px;
    font-size: 12px;
    font-weight: 500;
  }
  .choice-usage {
    gap: 16px;
  }
  .choice-amount {
    display: grid;
    min-width: 0;
    gap: 1px;
    color: var(--muted);
  }
  .choice-amount strong {
    color: var(--text);
    font-size: 22px;
    font-variant-numeric: tabular-nums;
  }
  .choice-date {
    color: var(--muted);
    font-size: 12px;
  }
  .choose-action {
    color: var(--accent);
    border-top: 1px solid var(--border);
    padding-block: 12px;
    font-size: 14px;
    font-weight: 600;
  }
  .selected-plan {
    padding: 10px 14px;
    border: 1px solid var(--success-border);
    border-radius: var(--radius-card);
    background: var(--success-soft);
    color: var(--accent-readable);
    outline-offset: 3px;
  }
  .selected-plan :global(svg),
  .choice-date :global(svg) {
    flex-shrink: 0;
  }
  .selected-plan :global(.btn) {
    margin-inline-start: auto;
    flex-shrink: 0;
    max-width: 45%;
    padding: 5px 7px;
    white-space: normal;
    color: var(--accent-readable);
  }
  @media (max-width: 767px) {
    .choices {
      gap: 12px;
      margin-top: 14px;
    }
    .choices :global(.plan-choice) {
      padding: 14px 16px 0;
      gap: 9px;
    }
    .selected-plan :global(.btn) {
      min-height: 44px;
    }
    .choice-amount strong {
      font-size: 20px;
    }
    .choose-action {
      padding-block: 10px;
    }
  }
</style>
