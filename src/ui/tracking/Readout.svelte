<script lang="ts">
  import type { Snippet } from 'svelte'
  let { label, children }: { label: string; children: Snippet } = $props()
</script>

<div>
  <small>{label}</small>
  <strong>{@render children()}</strong>
</div>
