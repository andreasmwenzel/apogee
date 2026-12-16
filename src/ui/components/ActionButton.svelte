<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import type { IconNode } from 'lucide'
  import Icon from './Icon.svelte'
  let {
    a,
    i,
    label,
    size,
    children,
    ...attrs
  }: HTMLButtonAttributes & { a?: string; i?: IconNode | null; label?: string; size?: number } = $props()
</script>

<button type="button" data-do={a} aria-label={label} title={label} {...attrs}>
  {#if i}<Icon {i} {size} />{/if}{@render children?.()}
</button>
