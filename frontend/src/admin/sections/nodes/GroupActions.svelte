<script lang="ts">
  import { AdminButton } from "$components/patterns/admin";
  import type { ConsoleNodesTranslate } from "$lib/admin/consoleNodesTypes";
  let {
    id,
    at,
    onEditGroup,
  }: {
    id: string;
    at: ConsoleNodesTranslate;
    onEditGroup: (id: string, remove?: boolean) => void;
  } = $props();
</script>

<div>
  <AdminButton size="sm" data-edit-group={id} onclick={() => onEditGroup(id)}
    >{at("console_draft_group_open")}</AdminButton
  >
  <AdminButton
    size="sm"
    variant="danger"
    data-delete-group={id}
    onclick={() => onEditGroup(id, true)}>{at("resource_ops_action_group_delete")}</AdminButton
  >
</div>

<style>
  div {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
