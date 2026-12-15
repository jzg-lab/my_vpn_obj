<script lang="ts">
  import {
    Activity,
    ArrowRight,
    CalendarDays,
    RefreshCw,
    ChevronRight,
    CircleQuestionMark,
    MessageSquare,
    Server,
  } from "$components/ui/icons.js";
  import ConfigAlertsBanner from "../../ConfigAlertsBanner.svelte";
  import ServiceTodo from "../operations/ServiceTodo.svelte";
  import type { GlobalOperations } from "$lib/admin/consoleGlobalOperations";
  import { AdminBadge, AdminButton } from "$components/patterns/admin/index.js";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import type { NodeAlertStatus } from "$lib/admin/readConsoleNodes";

  // Undefined means still loading. Null means that a count could not be verified.
  type Count = number | null | undefined;
  let {
    at,
    todos,
    todosLoading,
    issues,
    showHealth,
    onNavigateSection,
    openTodo,
    openServices,
    nodeCounts,
    waiting,
    onNodes,
    onTasks,
    onFeedback,
  }: {
    at: ConsoleNodesTranslate;
    todos: GlobalOperations | null;
    todosLoading: boolean;
    issues: { field: string; count: number }[];
    showHealth: () => void;
    onNavigateSection: (section: string) => void;
    openTodo: (id: string) => void;
    openServices: (status?: string) => void;
    nodeCounts: Partial<Record<NodeAlertStatus, Count>>;
    waiting: Count;
    onNodes: (status: NodeAlertStatus) => void;
    onTasks: () => void;
    onFeedback: () => void;
  } = $props();
  const id = $props.id();
  function value(count: Count) {
    return count ?? at(count === null ? "console_unknown" : "loading");
  }
  const items = $derived([
    {
      key: "tasks",
      icon: Activity,
      label: at("console_service_tasks"),
      count: todos?.total ?? (todosLoading ? undefined : null),
      tone: "warning",
      open: onTasks,
    },
    {
      key: "offline",
      icon: Server,
      label: at("console_nodes_offline_count"),
      action: at("console_check_offline"),
      count: nodeCounts.offline,
      tone: "danger",
      open: () => onNodes("offline"),
    },
    {
      key: "unknown",
      icon: CircleQuestionMark,
      label: at("console_nodes_unknown_count"),
      action: at("console_check_unknown"),
      count: nodeCounts.unknown,
      tone: "warning",
      open: () => onNodes("unknown"),
    },
    {
      key: "feedback",
      icon: MessageSquare,
      label: at("console_waiting_tickets"),
      action: at("console_feedback_jump", { count: value(waiting) }),
      count: waiting,
      tone: "info",
      open: onFeedback,
    },
  ]);
</script>

<div class="signals" role="group" aria-label={at("console_ops_signals")}>
  {#each items as item (item.key)}
    {@const Icon = item.icon}
    <AdminButton
      class="signal"
      variant="ghost"
      data-signal={item.key}
      data-tone={item.count === null ? "warning" : item.count ? item.tone : "muted"}
      aria-label={item.action}
      aria-describedby={item.key === "offline" || item.key === "unknown"
        ? `${id}-${item.key}`
        : undefined}
      onclick={item.open}
    >
      <Icon size={17} aria-hidden="true" />
      <span>{item.label}</span>
      <strong id={`${id}-${item.key}`} class:unavailable={item.count == null}
        >{value(item.count)}</strong
      >
      <ChevronRight size={14} aria-hidden="true" />
    </AdminButton>
  {/each}
</div>

{#if !todos && !todosLoading}<p role="status">{at("console_todos_unavailable")}</p>{/if}
{#if issues.length}
  <div class="health-issues">
    <AdminButton size="sm" variant="ghost" onclick={showHealth}>
      {at("console_health")}
      <ArrowRight size={14} aria-hidden="true" />
    </AdminButton>
    {#each issues as { field, count }}
      <AdminBadge variant={field.endsWith("_failed") ? "danger" : "warning"} wrap>
        {at(`console_health_${field}`)}
        {count}
      </AdminBadge>
    {/each}
    <small>{at("console_health_source")}</small>
  </div>
{/if}
<ConfigAlertsBanner {at} section="console-overview" onNavigate={onNavigateSection} />
{#if todos?.operations.length}
  <div class="todo-list">
    {#each todos.operations as operation (operation.record_type + ":" + operation.id)}
      <ServiceTodo {operation} {at} onopen={() => openTodo(operation.service_id)} />
    {/each}
  </div>
{/if}
<div class="service-actions">
  <AdminButton size="sm" onclick={() => openServices("expiring")}
    ><CalendarDays size={14} aria-hidden="true" />{at("console_filter_expiring")}</AdminButton
  >
  <AdminButton size="sm" onclick={() => openServices("sync_error")}
    ><RefreshCw size={14} aria-hidden="true" />{at("console_filter_sync_error")}</AdminButton
  >
  <AdminButton size="sm" variant="ghost" onclick={() => openServices()}
    >{at("console_services_lookup")}<ArrowRight size={14} aria-hidden="true" /></AdminButton
  >
</div>

<style>
  .signals {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin: 12px 0 0;
  }
  .signals :global(.signal) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    justify-content: start;
    align-items: center;
    min-width: 0;
    gap: 8px;
    min-height: 58px;
    height: auto;
    padding: 10px 12px;
    text-align: start;
    color: var(--admin-muted);
    background: var(--admin-surface-2);
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: 13px;
    font-weight: 550;
    line-height: 1.35;
  }
  .signals :global([data-tone="danger"]) {
    color: var(--danger-text);
    background: var(--danger-soft);
  }
  .signals :global([data-tone="warning"]) {
    color: var(--warning-text);
    background: var(--warning-soft);
  }
  .signals :global([data-tone="info"]) {
    color: var(--info-text);
    background: var(--info-soft);
  }
  .signals :global(.signal:hover) {
    box-shadow: inset 0 0 0 1px currentColor;
  }
  strong {
    font-size: 22px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .unavailable {
    font-size: 12px;
  }
  @media (max-width: 930px), (min-width: 1024px) and (max-width: 1200px) {
    .signals {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
  }
  @media (max-width: 600px) {
    .signals :global(.signal) {
      grid-template-columns: minmax(0, 1fr) auto auto;
      min-height: 48px;
      padding: 8px;
      gap: 4px;
      font-size: 12px;
    }
    .signals :global(.signal svg:first-child) {
      display: none;
    }
    strong {
      font-size: 18px;
    }
    .unavailable {
      max-width: 5em;
    }
  }
  .health-issues,
  .service-actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .health-issues {
    margin-top: 10px;
    font-size: 13px;
    color: var(--admin-muted);
  }
  .health-issues :global(.admin-btn) {
    padding-inline: 0;
  }
  .todo-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
    column-gap: 24px;
  }
  .service-actions {
    padding-top: 14px;
  }
  .service-actions :global(.admin-btn) {
    height: auto;
    min-height: 34px;
    white-space: normal;
    padding-block: 6px;
  }
  .service-actions :global(.admin-btn:last-child) {
    margin-left: auto;
  }

  @media (max-width: 720px) {
    .service-actions :global(.admin-btn:last-child) {
      margin-left: 0;
    }
  }
</style>
