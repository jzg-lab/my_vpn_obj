<script lang="ts">
  import { onDestroy } from "svelte";
  import { AdminTable, AdminBadge, AdminButton } from "$components/patterns/admin";
  import { serviceDate } from "$lib/webapp/independentServices";
  import { unwrap, type ApiClient } from "$lib/webapp/publicApi";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  import type { ResourceCatalog } from "$lib/admin/consoleResources";
  let {
    at,
    catalog,
    api,
  }: { at: ConsoleNodesTranslate; catalog?: ResourceCatalog; api?: ApiClient["api"] } = $props();
  let fetched = $state<ResourceCatalog>();
  let loading = $state(false);
  let failed = $state(false);
  const current = $derived(catalog ?? fetched);
  const items = $derived(current?.permissions ?? []);
  const missing = $derived(items.filter((item) => item.status === "missing").length);
  const controller = new AbortController();
  onDestroy(() => controller.abort());
  async function refresh() {
    if (!api || loading) return;
    loading = true;
    failed = false;
    fetched = undefined;
    try {
      fetched = unwrap(
        await api("/admin/console/resources/catalog", { signal: controller.signal })
      );
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }
</script>

{#if api || items.length}
  <details
    class="access"
    ontoggle={(event) => {
      if (event.currentTarget.open && !current) void refresh();
    }}
  >
    <summary
      >{at("access_title")}
      {#if missing}<AdminBadge variant="warning">{at("access_gaps", { count: missing })}</AdminBadge
        >{/if}</summary
    >
    <p>{at("access_hint")}</p>
    {#if api}<AdminButton disabled={loading} onclick={refresh}>{at("refresh")}</AdminButton>{/if}
    {#if loading}<p role="status">{at("loading")}</p>
    {:else if failed}<p role="alert">{at("console_catalog_load_failed")}</p>
    {:else if current && items.length}
      <p>{at("console_resource_observed_at")} · {serviceDate(current.observed_at)}</p>
      {#if missing}<p>{at("access_fix")}</p>{/if}
      <AdminTable layout="fixed">
        <thead
          ><tr
            ><th>{at("access_scope")}</th><th>{at("access_check")}</th><th
              >{at("access_receipt")}</th
            ></tr
          ></thead
        >
        <tbody>
          {#each items as item (item.operation)}
            {@const source = current.sources.find((s) => s.source === item.operation)}
            <tr data-access={item.operation}>
              <td data-label={at("access_scope")}
                >{at(
                  source ? "access_read_" + item.operation : "resource_ops_action_" + item.operation
                )}<br /><code>{item.scope}</code></td
              >
              <td data-label={at("access_check")}
                ><AdminBadge
                  wrap
                  variant={item.status === "missing"
                    ? "warning"
                    : item.status === "verified"
                      ? "success"
                      : "muted"}>{at(`access_${item.status}`)}</AdminBadge
                >
                {#if source}<br />{serviceDate(source.observed_at)}{/if}</td
              >
              <td data-label={at("access_receipt")}
                >{#if item.last_result && item.last_attempt_at}{at(
                    `access_receipt_${item.last_result}`
                  )}<br />{serviceDate(item.last_attempt_at)}{:else}—{/if}</td
              >
            </tr>
          {/each}
        </tbody></AdminTable
      >
    {:else if current}<p>{at("access_unknown")}</p>{/if}
  </details>
{/if}

<style>
  .access {
    min-width: 0;
    overflow-wrap: anywhere;
    grid-column: 1 / -1;
  }
  summary {
    cursor: pointer;
    padding-block: 8px;
    font-weight: 600;
  }
  p,
  code {
    color: var(--admin-muted);
  }
  td {
    overflow-wrap: anywhere;
  }
</style>
