<script lang="ts">
  import { cn } from "$lib/utils.js";

  type Props = {
    title?: string;
    value?: string;
    left?: string;
    percent?: number;
    warning?: boolean;
    premium?: boolean;
    comparison?: boolean;
    label?: string;
  };

  let {
    title = "",
    value = "",
    left = "",
    percent = 0,
    warning = false,
    premium = false,
    comparison = false,
    label = "",
  }: Props = $props();

  const clamped = $derived(Math.max(0, Math.min(100, Number(percent) || 0)));
  const percentLabel = $derived(clamped.toLocaleString(undefined, { maximumFractionDigits: 2 }));
</script>

<div
  class={cn(
    "admin-traffic-card",
    warning && "admin-traffic-card-warning",
    premium && "admin-traffic-card-premium"
  )}
>
  <div class="admin-traffic-head">
    <span>{title}</span>
    <strong>{value}</strong>
  </div>
  <div
    class={cn("admin-traffic-bar", premium && "admin-traffic-bar-premium")}
    aria-label={label || title}
    role={comparison ? "meter" : "progressbar"}
    aria-valuetext={comparison ? value : undefined}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(clamped)}
  >
    <span style={`width: ${clamped}%`}></span>
  </div>
  {#if !comparison}<div class="admin-traffic-meta">
      <span>{left}</span>
      <span>{percentLabel}%</span>
    </div>{/if}
</div>
