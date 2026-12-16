<script lang="ts">
  import type { IconNode } from 'lucide'
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'
  let { i, label, children }: { i: IconNode; label: string; children: Snippet } = $props()
</script>

<div class="row">
  <Icon {i} size={16} />{label}<b>{@render children()}</b>
</div>
