<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
  let {
    name,
    values,
    current,
  }: {
    name: string
    values: [string | number, string][]
    current: string | number | null
  } = $props()
</script>

<div class="choices">
  {#each values as [id, label]}
    <ActionButton a={name + '-' + id} aria-pressed={current === id}>
      {label}
    </ActionButton>
  {/each}
</div>
