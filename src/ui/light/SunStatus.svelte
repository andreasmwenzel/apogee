<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Sun, Moon } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { sunlight } from '../../world/ephemeris.ts'
  import Chevron from './Chevron.svelte'
  let { s }: { s: AppState } = $props()
  const f = $derived(s.f)
</script>

{#if f?.b.id}
  {@const light = sunlight(s.bodies, f.b, f.t, f)}
  {@const day = light.visibility >= 0.5}
  {@const status = light.visibility < 0.001 ? 'Eclipse' : light.visibility < 0.999 ? 'Penumbra' : 'Sunlit'}
  <ActionButton
    a="lighting"
    class={'sunStatus ' + (day ? 'lit' : 'shadow')}
    i={day ? Sun : Moon}
    aria-expanded={!!s.lightPanel}
    label="Solar and orbital data"
  >
    <span>{status}</span>
    <Chevron {s} />
  </ActionButton>
{/if}
