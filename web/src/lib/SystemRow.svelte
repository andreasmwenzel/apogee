<script lang="ts">
  import { Check } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import type { Catalog, SolarSystem } from '../../../src/hosted/api.ts'
  let {
    system,
    selectionTheme,
    connected,
    choose,
  }: {
    system: Catalog['systems'][number]
    selectionTheme: SolarSystem['theme'] | undefined
    connected: boolean
    choose: (id: string) => void
  } = $props()
  const { name, mode, selected, primaryColor } = $derived(system)
</script>

<button
  class="system"
  aria-pressed={selected}
  data-theme={selected ? selectionTheme : undefined}
  disabled={!connected}
  onclick={() => {
    if (!selected) choose(system.id)
  }}
>
  <span
    class="orb"
    data-color={primaryColor ?? 'neutral'}
    role="img"
    aria-label={primaryColor ? primaryColor + ' rocket trim' : 'Unpainted rocket'}
  ></span>
  <span class="label">
    {name}<small>
      {mode} · {system.shared ? 'Shared' : 'Personal'}{system.developerMode ? ' · Developer' : ''}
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
    --accent: var(--ap-accent);
    border-color: var(--accent);
    background: linear-gradient(105deg, var(--ap-selected), #0b192ee8);
    box-shadow: inset 3px 0 var(--accent);
  }
  .orb {
    width: 2.3rem;
    aspect-ratio: 1;
    border-radius: 50%;
    flex: none;
    background:
      radial-gradient(ellipse at 28% 21%, #ffffffe0, transparent 28%),
      repeating-linear-gradient(160deg, transparent 2px, #ffffff18 4px, transparent 6px),
      radial-gradient(
        circle at 32% 25%,
        var(--paint) 14%,
        color-mix(in srgb, var(--paint) 50%, #0c1840) 51%,
        #030a1a 78%
      );
    box-shadow: inset 0 0 0 1px #fff2;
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
  @media (max-height: 700px) {
    .system {
      padding-block: 0.45rem;
    }
  }
</style>
