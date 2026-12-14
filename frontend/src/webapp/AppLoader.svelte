<script lang="ts">
  import type { Snippet } from "svelte";
  import BrandMark from "$lib/webapp/BrandMark.svelte";
  import type { BrandConfig } from "$lib/webapp/types.js";

  let {
    brand,
    independent,
    label,
    failed = false,
    children,
  }: {
    brand: BrandConfig;
    independent: boolean;
    label: string;
    failed?: boolean;
    children?: Snippet;
  } = $props();
</script>

<div class="loader" class:service-loader={independent} role={failed ? "alert" : "status"}>
  {#if independent}
    <div class="service-emblem" class:loading={!failed} aria-hidden="true">
      <BrandMark {brand} independent />
    </div>
  {:else}
    <BrandMark {brand} size="md" />
  {/if}
  <div>{label}</div>
  {@render children?.()}
</div>

<style>
  .service-loader {
    gap: 16px;
    background: var(--bg);
    padding: 24px;
    text-align: center;
    font-weight: 500;
    font-size: 14px;
    line-height: 1.5;
  }
  .service-emblem {
    position: relative;
    display: grid;
    place-items: center;
    width: 76px;
    height: 76px;
    border-radius: 50%;
    background: var(--panel);
    box-shadow: var(--shadow-soft);
  }
  .service-emblem :global(.brand-mark) {
    width: 50px;
    height: 50px;
    color: var(--accent);
  }
  .service-emblem.loading::before {
    content: "";
    position: absolute;
    inset: -1px;
    border: 3px solid var(--border);
    border-top-color: var(--accent);
    border-right-color: var(--accent);
    border-radius: 50%;
    animation: loading-turn 1.3s linear infinite;
  }
  @keyframes loading-turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .service-emblem.loading::before {
      animation: none;
    }
  }
</style>
