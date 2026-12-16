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
  {dist(range)} away · {num(dv)} m/s available. Three burns will bring you alongside for fuel transfer. Cancel the
  maneuver to fly manually.
</p>
{#each plans as plan, i}
  <section>
    <Row i={Timer} label={i ? 'Fast approach' : 'Lowest fuel'}>{time(plan.eta)}</Row>
    <Row i={Flame} label="Cost">{num(plan.dv, 1)} <small>m/s</small></Row>
    <ActionButton
      a={(i ? 'fast-' : 'economy-') + id}
      label={i ? 'Fly fast approach' : 'Fly economical approach'}
      class={(i ? 'soft' : 'primary') + ' wide'}
      disabled={plan.dv > dv}
    >
      {plan.dv > dv
        ? 'Insufficient fuel'
        : 'Start rendezvous · ' + plan.turns + (plan.turns === 1 ? ' lap' : ' laps')}
    </ActionButton>
  </section>
{:else}
  <p>No safe path from this orbit. Move clear of the atmosphere and moon orbits first.</p>
{/each}
