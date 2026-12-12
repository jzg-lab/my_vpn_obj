<script lang="ts">
  import { groupEntryLabels } from "$lib/admin/nodeLabels";
  import { Checkbox } from "$components/ui";
  import type { ResourceCatalog } from "$lib/admin/consoleResources";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  let {
    catalog,
    selected,
    at,
    onchange,
  }: {
    catalog: ResourceCatalog;
    selected: string[];
    at: ConsoleNodesTranslate;
    onchange: (ids: string[]) => void;
  } = $props();
  const entries = $derived(groupEntryLabels(catalog, at("group_entry_unassigned")));
</script>

<fieldset>
  <legend>{at("console_group_lines")}</legend>
  <p>{at("console_group_lines_help")}</p>
  {#each entries as entry (entry.id)}
    <label>
      <Checkbox
        checked={selected.includes(entry.id)}
        title={entry.tag + " · " + entry.id}
        ariaLabel={entry.names + " · " + entry.detail}
        onCheckedChange={(checked) =>
          onchange(
            checked
              ? [...new Set([...selected, entry.id])].sort()
              : selected.filter((id) => id !== entry.id)
          )}
      />
      <span title={entry.detail}>
        {#each entry.lines as line}
          <span class="entry-name">{line.title}</span>
          {#if line.address}<small>{line.address}</small>{/if}
        {/each}
        {#if entry.showDetail}
          <small>{entry.detail}</small>
        {/if}
      </span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    min-width: 0;
    border: 0;
  }
  legend {
    font-weight: 600;
  }
  label {
    display: flex;
    align-items: start;
    gap: 10px;
  }
  p,
  span,
  legend {
    margin: 0;
    overflow-wrap: anywhere;
  }
  label > span {
    min-width: 0;
    flex: 1;
  }
  .entry-name {
    display: block;
    font-weight: 500;
  }
  .entry-name:not(:first-child) {
    margin-top: 6px;
  }
  small {
    display: block;
    color: var(--admin-muted);
  }
</style>
