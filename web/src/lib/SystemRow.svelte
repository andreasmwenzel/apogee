<script lang="ts">
  import type { Catalog } from '../../../src/hosted/api.ts'

  let {
    system,
    connected,
    choose,
  }: {
    system: Catalog['systems'][number]
    connected: boolean
    choose: (id: string) => void
  } = $props()

  // A Convex result can replace every object. Track the fields this row renders separately.
  const { name, mode, selected, systemTime } = $derived(system)
  const timestamp = $derived(new Date(systemTime * 1000).toISOString())
</script>

<button
  class="system"
  aria-pressed={selected}
  disabled={!connected}
  onclick={() => {
    if (!selected) choose(system.id)
  }}
>
  <span class="planet" class:sandbox={mode === 'sandbox'}></span>
  <span class="label">
    {name}<small>{mode}</small><time datetime={timestamp}>
      {timestamp.slice(0, 19).replace('T', ' ')} UTC
    </time>
  </span>
  {#if selected}<span class="check" aria-label="Selected">✓</span>{/if}
</button>
