<script lang="ts">
  import type { Snippet } from "svelte";
  import { AdminBadge } from "$components/patterns/admin/index.js";
  import { Check } from "$components/ui/icons.js";
  import Card from "$components/ui/card.svelte";
  import UsageRing from "$components/patterns/UsageRing.svelte";
  import BrandMark from "$lib/webapp/BrandMark.svelte";
  import type { BrandInfo } from "$lib/admin/appearanceOptions";
  import type { Translate } from "$lib/webapp/types";

  let {
    at,
    brand,
    brandEditor,
    behaviorEditor,
  }: {
    at: Translate;
    brand: BrandInfo;
    brandEditor: Snippet;
    behaviorEditor: Snippet;
  } = $props();

  const colors = $derived([
    ["--accent", at("appearance_token_accent")],
    ["--info", at("appearance_token_info")],
    ["--bg", at("appearance_token_bg")],
    ["--panel", at("appearance_token_panel")],
  ]);
</script>

<div class="service-appearance">
  <Card class="appearance-panel">
    <header>
      <h3>{at("appearance_service_theme")}</h3>
      <AdminBadge variant="success" wrap>
        <Check size={14} />{at("appearance_demo_active")}
      </AdminBadge>
    </header>
    <p>{at("appearance_service_scope")}</p>
    <figure>
      <div class="sample">
        <div class="sample-title">
          <BrandMark {brand} independent />
          <strong>{brand.title || at("appearance_service_theme")}</strong>
        </div>
        {#each [32, 68] as percent}
          <div class="sample-plan">
            <UsageRing
              {percent}
              size={58}
              secondary={percent === 68}
              ariaLabel={at("services_used") + " " + percent + "%"}
              unknownLabel={at("console_unknown")}
            />
            <div>
              <strong>{percent === 32 ? at("services_monthly") : at("services_total")}</strong>
              <progress
                aria-label={at("services_used")}
                class:secondary={percent === 68}
                value={percent}
                max="100"
              ></progress>
            </div>
          </div>
        {/each}
      </div>
      <figcaption>{at("appearance_service_sample")}</figcaption>
    </figure>
    <ul>
      {#each colors as [color, label]}
        <li><span style:background={"var(" + color + ")"}></span>{label}</li>
      {/each}
    </ul>
  </Card>
  <Card class="appearance-panel editor">
    {@render brandEditor()}
    {@render behaviorEditor()}
  </Card>
</div>

<style>
  .service-appearance {
    display: grid;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    gap: 20px;
    max-width: 1210px;
    align-items: start;
    overflow-wrap: anywhere;
    container-type: inline-size;
  }
  .service-appearance :global(.appearance-panel) {
    min-width: 0;
    background: var(--panel);
    padding: 22px;
    margin: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-soft);
  }
  header,
  .sample-title,
  .sample-plan,
  li {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header {
    justify-content: space-between;
  }
  header :global(.admin-badge) {
    gap: 4px;
    flex-shrink: 0;
    max-width: 46%;
  }
  h3,
  p,
  figure,
  ul {
    margin: 0;
  }
  h3 {
    font-size: 17px;
    font-weight: 600;
  }
  p {
    color: var(--muted);
    margin: 6px 0 18px;
    font-size: 13px;
    line-height: 1.6;
  }
  figure {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    padding: 22px 18px 14px;
  }
  .sample {
    max-width: 340px;
    margin: auto;
    display: grid;
    gap: 10px;
  }
  .sample-title {
    font-size: 16px;
    margin-bottom: 3px;
  }
  .sample-plan {
    background: var(--panel);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-soft);
    border-radius: var(--radius-card);
    padding: 12px 16px;
    gap: 16px;
  }
  .sample-plan > div:last-child {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    display: grid;
    gap: 9px;
  }
  figcaption {
    text-align: center;
    font-size: 12px;
    color: var(--muted);
    margin-top: 14px;
  }
  ul {
    list-style: none;
    padding: 18px 0 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    font-size: 13px;
    color: var(--muted);
  }
  li span {
    width: 28px;
    height: 22px;
    flex-shrink: 0;
    border-radius: 6px;
    border: 1px solid var(--border);
  }
  @container (max-width: 850px) {
    .service-appearance :global(.appearance-panel) {
      grid-column: 1 / -1;
      padding: 16px;
    }
  }
</style>
