<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { rehearse } from '../../vehicle/rehearsal.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import { num, dist } from '../components/model.ts'
  import { complete } from '../../vehicle/parts.ts'
  let { s }: { s: AppState } = $props()
  const { bodies, site, config, past } = $derived(s)
  const last = $derived(past.findLast((entry) => entry.config !== config)?.config)
  const test = $derived(rehearse(bodies, site, config, true))
  const previous = $derived(last && complete(last) && rehearse(bodies, site, last, true))
</script>

{#if test.ap}
  {@const change = previous && previous.ap != null ? test.ap - previous.ap : 0}
  <ActionButton class="testStand" a="flightPlan" label="Vertical test · Open flight plan">
    <span>
      <small>Vertical test</small>
      <strong>{dist(test.ap)}</strong>
    </span>
    {#if Number.isFinite(change) && Math.abs(change) > 1}<span>
        <small>Change</small>
        <b class={change > 0 ? 'gain' : ''}>
          {change > 0 ? '+' : ''}
          {dist(change)}
        </b>
      </span>{:else}<span>
        <small>Core burn</small>
        <b>{num(test.steps[1].t, 1)} s</b>
      </span>{/if}
  </ActionButton>
{/if}
