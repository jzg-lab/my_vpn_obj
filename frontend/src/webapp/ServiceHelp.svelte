<script lang="ts">
  import { LifeBuoy, CircleQuestionMark, ChevronDown, ChevronRight } from "$components/ui/icons.js";
  import Button from "$components/ui/button.svelte";
  import type { Translate } from "$lib/webapp/types.js";
  let { t, onSupport }: { t: Translate; onSupport?: () => void } = $props();
</script>

<div class="service-assistance">
  <details>
    <summary
      ><CircleQuestionMark size={19} />{t("wa_services_how_usage")}<ChevronDown
        size={16}
      /></summary
    >
    <p>{t("wa_services_counted_usage")}</p>
  </details>
  {#if onSupport}<Button variant="ghost" onclick={onSupport}
      ><LifeBuoy size={19} />{t("wa_services_support_link")}<ChevronRight size={16} /></Button
    >{/if}
</div>

<style>
  .service-assistance summary {
    cursor: pointer;
  }
  .service-assistance p {
    margin: 0;
    line-height: 1.6;
  }
  .service-assistance {
    display: grid;
    gap: 10px;
  }
  .service-assistance details,
  .service-assistance :global(.btn) {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
  }
  .service-assistance summary,
  .service-assistance :global(.btn) {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    font-size: 14px;
    line-height: 1.5;
    text-align: start;
    justify-content: flex-start;
    color: var(--text);
    font-weight: 500;
  }
  .service-assistance details[open] summary :global(svg:last-child) {
    transform: rotate(180deg);
  }
  .service-assistance summary::-webkit-details-marker {
    display: none;
  }
  .service-assistance :global(svg:first-child) {
    color: var(--accent);
    flex-shrink: 0;
  }
  .service-assistance :global(svg:last-child) {
    margin-left: auto;
    flex-shrink: 0;
  }
  .service-assistance p {
    padding: 0 16px 14px;
    font-size: 13px;
    color: var(--muted);
  }
</style>
