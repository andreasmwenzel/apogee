<script lang="ts">
  import type { Stage } from '../../vehicle/assembly.ts'
  import { pipeFlow, plumbed } from '../../flight/pipe-flow.ts'
  import { pumpRates } from '../../flight/pump.ts'
  import { num } from '../components/model.ts'
  let { stack, throttle }: { stack: Stage[]; throttle?: number } = $props()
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
        {#if i === current && plumbed(stack)}
          {@const flow = pipeFlow(stack, throttle ?? 0)}
          {@const outlets = [...flow.ports.values()].filter((p) =>
            p.tank.outlets.some((id) => flow.ports.has(id)),
          )}
          {#if outlets.length}
            <div class="pump">
              <span>Fuel pumps</span><span>{num(outlets.reduce((sum, p) => sum + p.sent, 0))} kg/s</span>
            </div>
          {/if}
        {/if}
        {#if i === current && stack[0].pump && stack[1]}
          {@const flow = pumpRates(stack, throttle ?? 0)}
          <div class="pump">
            <span>{stack[0].pump === 'inward' ? 'Side → Core' : 'Core → Side'}</span>
            <span>
              {throttle == null
                ? 'Pump'
                : !flow.from.fuel
                  ? 'Dry'
                  : !flow.transfer
                    ? 'Full'
                    : num(flow.transfer) + ' kg/s'}
            </span>
          </div>
        {/if}
      </div>
    </div>
  {/each}
</div>

<style>
  .pump {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 3px;
    color: var(--ap-accent);
    font-size: 11px;
    margin-top: 3px;
  }
</style>
