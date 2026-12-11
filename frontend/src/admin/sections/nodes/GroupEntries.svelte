<script lang="ts">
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
  const entries = $derived(
    catalog.profiles.flatMap((profile) =>
      profile.inbounds.map((inbound) => ({
        ...inbound,
        profile: profile.name,
        nodes: catalog.nodes
          .filter((node) => node.profile_id === profile.id && node.inbound_ids.includes(inbound.id))
          .map((node) => node.name),
      }))
    )
  );
</script>

<fieldset>
  <legend>{at("console_group_lines")}</legend>
  <p>{at("console_group_lines_help")}</p>
  {#each entries as entry}
    {@const names = entry.nodes.join(" · ") || at("group_entry_unassigned")}
    <label>
      <Checkbox
        checked={selected.includes(entry.id)}
        title={entry.tag + " · " + entry.id}
        ariaLabel={names + " · " + entry.tag + " · " + entry.profile}
        onCheckedChange={(checked) =>
          onchange(
            checked
              ? [...new Set([...selected, entry.id])].sort()
              : selected.filter((id) => id !== entry.id)
          )}
      />
      <span>{names}<small>{entry.tag} · {entry.profile}</small></span>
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
  small {
    display: block;
    color: var(--admin-muted);
  }
</style>
