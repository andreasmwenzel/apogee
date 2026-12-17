<script lang="ts">
  import type { Stage } from '../../vehicle/assembly.ts'
  import { fuelSource } from '../../flight/fuel.ts'
  import { num } from '../components/model.ts'
  const sources = {
    local: 'Isolated',
    empty: 'Empty',
    outer: 'Outer feed',
    core: 'Core feed',
    together: 'Shared',
  }
  let { stack }: { stack: Stage[] } = $props()
  const current = $derived(stack[0]?.waiting && stack[0].airStart === false ? 1 : 0)
</script>

<div class="stack">
  {#each stack as st, i (stack.length - i)}
    <div class={'stageRow ' + (i === current ? 'current' : '')}>
      <span>{String(stack.length - i).padStart(2, '0')}</span>
      <div>
        <div class="stageLabel" id={i === current ? 'stageName' : undefined}>
          {st.name}
          <b>{num((100 * st.fuel) / (st.full || 1))}%</b>
        </div>
        <div class="fuel">
          <i style:transform={'scaleX(' + st.fuel / (st.full || 1) + ')'}></i>
        </div>
        {#if i === current && stack[0].feed && stack[1]}
          {@const other = stack[1 - current]}
          <div class="feed">
            <span>{sources[fuelSource(stack)]}</span>
            <span>{current ? 'Outer' : 'Core'} {num((100 * other.fuel) / (other.full || 1))}%</span>
          </div>
        {/if}
      </div>
    </div>
  {/each}
</div>

<style>
  .feed {
    display: flex;
    justify-content: space-between;
    gap: 4px;
    flex-wrap: wrap;
    color: var(--ap-accent);
    font-size: 11px;
    margin-top: 3px;
  }
</style>
