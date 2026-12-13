<script lang="ts">
  import { navigateConsoleLink } from "$lib/admin/consoleNavigation";
  import { planHref, type PlanReference, type GroupPlans } from "$lib/admin/groupPlans";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import { serviceBytes } from "$lib/admin/servicePlans";
  let {
    id,
    currentUrl,
    routePrefix,
    plans,
    at,
    expanded = false,
  }: {
    id: string;
    currentUrl: string;
    routePrefix: string;
    plans: GroupPlans;
    at: ConsoleNodesTranslate;
    expanded?: boolean;
  } = $props();
  const matches = $derived(typeof plans === "string" ? [] : (plans.get(id) ?? []));
</script>

{#snippet planName(plan: PlanReference)}
  <a href={planHref(currentUrl, routePrefix, plan)} onclick={navigateConsoleLink}>
    {plan.terms
      .name}{#if !expanded && matches.some((other) => other.id !== plan.id && other.terms.name === plan.terms.name)}
      · …{plan.id.slice(-8)}{/if}
  </a>
  {#if !plan.enabled}<span> · {at("services_disabled")}</span>{/if}
{/snippet}
<div class="group-plans">
  <span>{at("console_group_plans")}</span>
  {#if typeof plans === "string"}
    <span>{at(plans === "loading" ? "loading" : "console_group_plans_unknown")}</span>
  {:else if !matches.length}
    <span>{at("console_group_plans_none")}</span>
  {:else}
    <div>
      {#each matches.slice(0, expanded ? matches.length : 2) as plan (plan.id)}
        <div>
          {@render planName(plan)}
          {#if expanded}<span>
              · {at(`services_${plan.terms.traffic_rule}`)}
              {serviceBytes(plan.terms.quota_bytes)} · {at("console_plan_days", {
                days: plan.terms.validity_days,
              })} · …{plan.id.slice(-8)}</span
            >{/if}
        </div>
      {/each}
      {#if !expanded && matches.length > 2}
        <details>
          <summary>{at("console_more_plans", { count: matches.length - 2 })}</summary>
          {#each matches.slice(2) as plan (plan.id)}
            <div>{@render planName(plan)}</div>
          {/each}
        </details>
      {/if}
    </div>
  {/if}
</div>

<style>
  .group-plans {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    font-size: 13px;
    color: var(--admin-muted);
    line-height: 24px;
    overflow-wrap: anywhere;
  }
  a:hover {
    color: var(--accent);
  }
  a {
    display: inline-block;
    min-height: 24px;
    text-decoration: underline;
    text-decoration-color: var(--admin-muted);
    text-underline-offset: 4px;
    color: var(--admin-text);
    font-weight: 550;
  }
  summary {
    cursor: pointer;
    min-height: 24px;
  }
</style>
