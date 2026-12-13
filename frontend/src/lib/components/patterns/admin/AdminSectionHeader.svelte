<script lang="ts">
  type Props = {
    description?: string;
    title?: string;
    stackOnMobile?: boolean;
  };

  let { title = "", description = "", stackOnMobile = false }: Props = $props();
</script>

<div class="admin-dashboard-section-head" class:responsive={stackOnMobile}>
  <h3>{title}</h3>
  {#if description}
    <small>{description}</small>
  {/if}
</div>

<style>
  @media (max-width: 720px) {
    .admin-dashboard-section-head.responsive {
      flex-direction: column;
      gap: 5px;
      line-height: 1.5;
      margin: 0;
    }
  }
</style>
