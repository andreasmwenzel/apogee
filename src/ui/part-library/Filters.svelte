<script lang="ts">
  import { Funnel } from 'lucide'
  import { diameters, type Family } from '../../vehicle/catalog/types.ts'
  import Icon from '../components/Icon.svelte'
  import { familyColors, ranges } from './model.ts'
  let {
    slot,
    family = $bindable(),
    diameter = $bindable(),
    range = $bindable(),
  }: {
    slot: 'tank' | 'engine'
    family: Family | ''
    diameter: number
    range: number
  } = $props()
  let panel: HTMLDivElement
  const active = $derived(
    [family, diameter ? 'Ø ' + diameter + ' m' : '', range ? ranges[slot][range] : '']
      .filter(Boolean)
      .join(' · '),
  )
  function handleKey(event: KeyboardEvent) {
    if (panel.matches(':popover-open')) event.stopPropagation()
  }
</script>

<svelte:window onkeydowncapture={handleKey} />
<button
  class="filter"
  class:active={!!active}
  aria-label="Filter parts"
  title={active || 'Filter parts'}
  popovertarget="part-filters"
>
  <Icon i={Funnel} size={17} />
</button>
<div id="part-filters" popover="auto" bind:this={panel}>
  <label>
    Family
    <select bind:value={family}>
      <option value="">All families</option>
      {#each Object.keys(familyColors) as name}<option>{name}</option>{/each}
    </select>
  </label>
  <label>
    Diameter
    <select bind:value={diameter}>
      <option value={0}>All diameters</option>
      {#each diameters as size}<option value={size}>{size} m</option>{/each}
    </select>
  </label>
  <label>
    {slot === 'tank' ? 'Installed height' : 'Thrust'}
    <select bind:value={range}>
      {#each ranges[slot] as name, i}<option value={i}>{name}</option>{/each}
    </select>
  </label>
  <div class="actions">
    <button
      onclick={() => {
        diameter = 0
        family = ''
        range = 0
      }}
    >
      Reset
    </button>
    <button class="active" onclick={() => panel.hidePopover()}>Done</button>
  </div>
</div>

<style>
  .filter {
    anchor-name: --parts-filter;
    min-width: 44px;
    min-height: 44px;
    border: var(--line);
    border-radius: 9px;
    color: var(--ap-muted);
  }
  .active {
    color: var(--ap-accent);
    background: var(--ap-selected);
    border-color: var(--ap-accent);
  }
  #part-filters {
    position: fixed;
    position-anchor: --parts-filter;
    inset: auto;
    top: 50%;
    left: 50%;
    translate: -50% -50%;
    max-height: 90dvh;
    margin: 0;
    width: min(226px, 90vw);
    padding: 12px;
    pointer-events: auto;
    background: var(--ap-panel);
    border: var(--line);
    border-radius: var(--ap-radius);
    color: var(--ap-text);
    box-shadow: 0 10px 24px #0008;
  }
  @supports (top: anchor(bottom)) {
    @media (min-height: 780px), (min-width: 760px) and (min-height: 620px) {
      #part-filters {
        top: anchor(bottom);
        left: anchor(right);
        translate: -100% 4px;
      }
    }
  }
  label {
    display: grid;
    line-height: 1.3;
    gap: 4px;
    color: var(--ap-muted);
    font-size: 13px;
    margin-bottom: 9px;
  }
  select {
    color: var(--ap-text);
    background: var(--ap-raised);
    padding: 0 8px;
    border: var(--line);
    border-radius: 7px;
    min-height: 44px;
    font-size: 14px;
  }
  .actions {
    display: flex;
    gap: 6px;
  }
  .actions button {
    flex: 1;
    min-height: 44px;
  }
</style>
