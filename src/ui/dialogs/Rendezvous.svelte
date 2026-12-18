<script lang="ts">
  import type { rendezvousPlans } from '../../fleet/rendezvous.ts'
  import { Flame, Timer } from 'lucide'
  import { time, num, dist } from '../components/model.ts'
  import Row from '../components/Row.svelte'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    plans,
    range,
    replan,
    dv,
    id,
  }: { plans: ReturnType<typeof rendezvousPlans>; range: number; replan: boolean; dv: number; id: string } =
    $props()
</script>

{#if replan}<p>Flight interrupted. The target may have moved. Choose a new approach before burning.</p>{/if}
<p>
  {dist(range)} away · {num(dv)} m/s available. Choose a three-burn plan to review on the map.
</p>
{#each plans as plan, i}
  <section>
    <Row i={Timer} label={i ? 'Fast approach' : 'Lowest fuel'}>{time(plan.eta)}</Row>
    <Row i={Flame} label="Cost">{num(plan.dv, 1)} <small>m/s</small></Row>
    <ActionButton
      a={(i ? 'fast-' : 'economy-') + id}
      label={i ? 'Plan fast approach' : 'Plan economical approach'}
      class={(i ? 'soft' : 'primary') + ' wide'}
    >
      {'Plan · ' + plan.turns + (plan.turns === 1 ? ' lap' : ' laps')}{plan.dv > dv ? ' · Over budget' : ''}
    </ActionButton>
  </section>
{:else}
  <p>No safe path from this orbit. Move clear of the atmosphere and moon orbits first.</p>
{/each}

{#if id === 'meridian'}<ActionButton a="target-meridian" class="soft wide">
    Target station only
  </ActionButton>{/if}
