<script lang="ts">
  import type { IconNode } from 'lucide'
  let { i, size = 18 }: { i: IconNode; size?: number } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.85"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#each i as [tag, attrs]}
    <svelte:element this={tag} {...attrs} />
  {/each}
</svg>
