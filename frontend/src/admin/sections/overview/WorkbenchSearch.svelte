<script lang="ts">
  import Relationships from "../Relationships.svelte";
  import type { ApiClient } from "$lib/webapp/publicApi";
  import { AdminButton, AdminListToolbar } from "$components/patterns/admin/index.js";
  import Input from "$components/ui/input.svelte";
  import { Search, RefreshCw, UserPlus, MessageSquare } from "$components/ui/icons.js";
  import type { ServiceTranslate } from "$lib/admin/servicePlans";

  const scopes = [
    ["customer", "console_customers", "users_search_placeholder"],
    ["service", "console_lookup_service", "console_search"],
    ["node", "console_nodes", "console_nodes_search"],
  ] as const;
  type Scope = (typeof scopes)[number][0];
  let {
    at,
    api,
    routePrefix,
    loading,
    onrefresh,
    onfeedback,
    waiting,
    oncustomer,
    onservice,
    onnode,
  }: {
    at: ServiceTranslate;
    api: ApiClient["api"];
    routePrefix: string;
    loading: boolean;
    onrefresh: () => void;
    onfeedback: () => void;
    waiting: number | null;
    oncustomer: (query: string, activate: boolean) => void;
    onservice: (query: string) => void;
    onnode: (query: string) => void;
  } = $props();

  let scope = $state<Scope>("customer");
  const queries = $state<Record<Scope, string>>({ customer: "", service: "", node: "" });
  const hint = $derived(at(scopes.find(([key]) => key === scope)![2]));
  function submitLookup() {
    const query = queries[scope].trim();
    if (scope === "customer") oncustomer(query, false);
    else if (scope === "service") onservice(query);
    else onnode(query);
  }
</script>

<header class="overview-intro">
  <h2>{at("console_overview")}</h2>
  <div class="lookup">
    <div class="scopes" role="group" aria-label={at("console_lookup_scope")}>
      {#each scopes as [key, label]}
        <AdminButton
          size="sm"
          variant="ghost"
          aria-pressed={scope === key}
          onclick={() => (scope = key)}>{at(label)}</AdminButton
        >
      {/each}
    </div>
    <AdminListToolbar onsubmit={submitLookup}>
      {#snippet search()}
        <Input
          type="search"
          aria-label={hint}
          placeholder={hint}
          maxlength={200}
          bind:value={queries[scope]}
        />
      {/snippet}
      {#snippet searchActions()}
        <AdminButton type="submit"
          ><Search size={15} aria-hidden="true" />{at("search")}</AdminButton
        >
      {/snippet}
    </AdminListToolbar>
  </div>
  <div class="actions">
    <Relationships {api} {at} {routePrefix} />
    <AdminButton
      variant="primary"
      onclick={() => oncustomer(scope === "customer" ? queries.customer.trim() : "", true)}
    >
      <UserPlus size={16} aria-hidden="true" />{at("console_activate_customer")}
    </AdminButton>
    <AdminButton
      class="feedback-jump"
      onclick={onfeedback}
      aria-label={at("console_feedback_jump", { count: waiting ?? at("console_unknown") })}
      title={at("console_feedback_waiting")}
    >
      <MessageSquare size={16} aria-hidden="true" />{waiting ?? at("console_unknown")}
    </AdminButton>
    <AdminButton
      disabled={loading}
      onclick={onrefresh}
      aria-label={at("refresh")}
      title={at("refresh")}
      size="icon"
    >
      <RefreshCw size={16} aria-hidden="true" />
    </AdminButton>
  </div>
</header>

<style>
  .overview-intro,
  .lookup,
  .actions,
  .scopes {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 10px;
  }
  .overview-intro h2 {
    display: none;
    margin: 0;
    font-size: 23px;
    line-height: 1.28;
    font-weight: 650;
  }
  @media (min-width: 1250px) {
    .overview-intro h2 {
      display: block;
    }
    .overview-intro {
      background: var(--panel);
      margin: 0 calc(-1 * var(--console-gutter)) 6px;
      padding: 16px var(--console-gutter);
      border-bottom: 1px solid var(--admin-border);
    }
    .lookup :global(.admin-list-toolbar) {
      max-width: 440px;
      margin-left: auto;
    }
    .lookup .scopes {
      background: var(--panel-2);
    }
    .lookup .scopes :global(.admin-btn[aria-pressed="true"]) {
      background: var(--admin-surface);
      color: var(--accent-readable);
    }
    .overview-intro .lookup {
      max-width: none;
    }
  }
  .overview-intro {
    gap: 18px;
    justify-content: space-between;
  }
  .lookup {
    flex: 1;
    max-width: 790px;
  }
  .scopes {
    padding: 3px;
    border-radius: 10px;
    gap: 2px;
    background: var(--admin-surface);
    border: 1px solid var(--admin-border);
    flex-shrink: 0;
  }
  .scopes :global(.admin-btn) {
    flex: 1;
    min-height: 30px;
    padding-inline: 12px;
  }
  .scopes :global(.admin-btn[aria-pressed="true"]) {
    color: var(--admin-text);
    background: color-mix(in srgb, var(--admin-text) 9%, var(--admin-surface));
    box-shadow: 0 1px 3px rgb(0 0 0 / 10%);
  }
  .lookup :global(.admin-list-toolbar) {
    flex: 1;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
  }
  .actions {
    flex-wrap: wrap;
  }
  .actions :global(.admin-btn) {
    min-height: 38px;
  }
  @media (max-width: 1199px) {
    .overview-intro {
      gap: 12px;
    }
    .scopes :global(.admin-btn) {
      padding-inline: 8px;
    }
  }
  .actions :global(.feedback-jump) {
    display: none;
  }
  @media (max-width: 1149px) {
    .actions :global(.feedback-jump) {
      display: inline-flex;
      padding-inline: 10px;
    }
  }
  @media (max-width: 890px), (min-width: 1024px) and (max-width: 1149px) {
    .overview-intro {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }
    .actions {
      justify-content: flex-end;
    }
    .actions :global(.admin-btn-primary) {
      flex: 1 0 auto;
      max-width: 360px;
      white-space: normal;
      height: auto;
      padding-block: 7px;
    }
    .lookup {
      max-width: none;
    }
  }
  @media (max-width: 600px) {
    .actions {
      gap: 6px;
    }
    .actions :global(.admin-btn) {
      padding-inline: 8px;
    }
    .actions :global(.admin-btn-primary) {
      max-width: none;
    }
    .actions :global(svg) {
      flex-shrink: 0;
    }
    .lookup {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    .scopes :global(.admin-btn) {
      min-height: 34px;
      padding-inline: 4px;
    }
  }
</style>
