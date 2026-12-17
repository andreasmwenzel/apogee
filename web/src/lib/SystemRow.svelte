<script lang="ts">
  import { Check, Rocket } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'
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
  const { name, mode, selected, scale, primaryColor } = $derived(system)
</script>

<button
  class="system"
  aria-pressed={selected}
  disabled={!connected}
  onclick={() => {
    if (!selected) choose(system.id)
  }}
>
  <span
    class="trim"
    data-color={primaryColor ?? 'neutral'}
    role="img"
    aria-label={primaryColor ? primaryColor + ' rocket trim' : 'Unpainted rocket'}
  >
    <Icon i={Rocket} size={23} />
  </span>
  <span class="label">
    {name}<small>
      {mode} · {scale === 'full'
        ? 'Full size'
        : scale === 1
          ? 'Standard'
          : scale === 0.65
            ? 'Small'
            : 'Large'}
    </small>
  </span>
  {#if selected}<Icon i={Check} />{/if}
</button>

<style>
  .system {
    display: flex;
    align-items: center;
    gap: 1rem;
    width: 100%;
    border: 1px solid var(--line);
    background: linear-gradient(135deg, #15253bd9, #091629e6);
    text-align: left;
    padding: 0.86rem 1rem;
    font-size: 1.17rem;
  }
  .system[aria-pressed='true'] {
    border-color: var(--accent);
    background: linear-gradient(105deg, var(--ap-selected), #0b192ee8);
    box-shadow: inset 3px 0 var(--accent);
  }
  .trim {
    display: grid;
    place-items: center;
    width: 2.3rem;
    aspect-ratio: 1;
    border-radius: 0.55rem;
    flex: none;
    background: color-mix(in srgb, var(--paint) 16%, #091527);
    border-bottom: 3px solid var(--paint);
  }
  .label {
    flex: 1;
    overflow-wrap: anywhere;
  }
  small {
    text-transform: capitalize;
    color: var(--muted);
    font: 450 0.86rem var(--ap-font);
    letter-spacing: 0;
    margin-top: 0.15rem;
  }
</style>
