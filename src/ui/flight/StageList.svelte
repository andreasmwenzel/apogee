<script lang="ts">
  import type { Stage } from '../../vehicle/assembly.ts'
  import { num } from '../components/model.ts'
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
      </div>
    </div>
  {/each}
</div>
