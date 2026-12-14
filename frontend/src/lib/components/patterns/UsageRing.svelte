<script lang="ts">
  let {
    percent,
    size = 76,
    secondary = false,
    warning = false,
    danger = false,
    caption = "",
    unknownLabel,
    ariaLabel,
  }: {
    percent: number | null;
    size?: number;
    secondary?: boolean;
    warning?: boolean;
    danger?: boolean;
    caption?: string;
    unknownLabel: string;
    ariaLabel: string;
  } = $props();

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const value = $derived(percent === null ? null : Math.max(0, Math.min(100, percent)));
  const dashOffset = $derived(value === null ? circumference : circumference * (1 - value / 100));
</script>

<div
  class="usage-ring"
  class:unknown={value === null}
  class:secondary={secondary && value !== null}
  class:warning={warning && value !== null}
  class:danger={danger && value !== null}
  role="img"
  aria-label={ariaLabel}
  style={`--ring-size:${size}px`}
>
  <svg viewBox="0 0 96 96" aria-hidden="true">
    <circle class="track" cx="48" cy="48" r={radius} />
    {#if value !== 0}<circle
        class="value"
        cx="48"
        cy="48"
        r={radius}
        stroke-dasharray={circumference}
        stroke-dashoffset={dashOffset}
      />{/if}
  </svg>
  <span class="usage-ring-value"
    >{value === null ? unknownLabel : `${value.toFixed(1).replace(/\.0$/, "")}%`}</span
  >
  {#if caption}<small>{caption}</small>{/if}
</div>

<style>
  .usage-ring {
    position: relative;
    display: grid;
    width: var(--ring-size);
    height: var(--ring-size);
    flex: 0 0 var(--ring-size);
    place-items: center;
    align-content: center;
    gap: 1px;
    color: var(--text);
    font-size: clamp(12px, calc(var(--ring-size) * 0.18), 18px);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .usage-ring-value {
    position: relative;
  }
  .usage-ring small {
    position: relative;
    color: var(--muted);
    font-size: clamp(9px, calc(var(--ring-size) * 0.112), 11px);
    font-weight: 500;
    line-height: 1.1;
    text-align: center;
    max-width: calc(var(--ring-size) * 0.67);
    overflow-wrap: anywhere;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  circle {
    fill: none;
    stroke-width: 8;
  }
  .track {
    stroke: var(--panel-3, var(--border));
  }
  .value {
    stroke: var(--accent);
    stroke-linecap: round;
    transition: stroke-dashoffset 180ms ease;
  }
  .secondary .value {
    stroke: var(--info);
  }
  .unknown {
    color: var(--muted);
  }
  .unknown .usage-ring-value {
    font-size: clamp(10px, calc(var(--ring-size) * 0.125), 13px);
    line-height: 1.15;
    max-width: calc(var(--ring-size) * 0.69);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .unknown .value {
    stroke: var(--border-strong);
    stroke-dasharray: 3 7;
  }
  .warning {
    color: var(--warning-text, var(--warning));
  }
  .warning .value {
    stroke: var(--warning);
  }
  .danger {
    color: var(--danger-text, var(--danger));
  }
  .danger .value {
    stroke: var(--danger);
  }
  @media (prefers-reduced-motion: reduce) {
    .value {
      transition: none;
    }
  }
</style>
