<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import type { IconNode } from 'lucide'
  import Icon from './Icon.svelte'
  let {
    a,
    i,
    label,
    size,
    variant,
    children,
    ...attrs
  }: HTMLButtonAttributes & {
    a?: string
    i?: IconNode | null
    label?: string
    size?: number
    variant?: 'primary' | 'secondary' | 'stage'
  } = $props()
</script>

<button type="button" data-do={a} data-variant={variant} aria-label={label} title={label} {...attrs}>
  {#if i}<Icon {i} {size} />{/if}{@render children?.()}
</button>

<style>
  button[data-variant] {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5em;
    min-height: max(var(--ap-target), 2.65em);
    min-width: var(--ap-target);
    border: 1px solid var(--ap-line);
    border-radius: var(--ap-radius);
    padding: 0.5em 0.85em;
    font: inherit;
    font-weight: 620;
    line-height: 1.2;
    white-space: normal;
    cursor: pointer;
    color: var(--ap-text);
    background: var(--ap-raised);
  }
  button[data-variant] :global(svg) {
    width: 1.15em;
    height: 1.15em;
    flex: none;
  }
  button[data-variant='primary'],
  button[data-variant='stage'] {
    background: var(--ap-accent);
    border-color: transparent;
    color: var(--ap-space);
  }
  button[data-variant='stage'] {
    background: var(--ap-action);
  }
  button[data-variant]:hover:not(:disabled) {
    filter: brightness(1.12);
  }
  button[data-variant]:disabled {
    color: var(--ap-muted);
    background: var(--ap-panel);
    border-color: var(--ap-line);
    cursor: default;
  }
  button[data-variant][aria-pressed='true'] {
    background: var(--ap-selected);
    color: var(--ap-accent);
    border-color: var(--ap-accent);
  }
</style>
