<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { Body } from '../../world/system.ts'
  import { Sun, Globe, Orbit } from 'lucide'
  import Icon from '../components/Icon.svelte'
  import { time } from '../components/model.ts'
  import { coordinates, spinPeriod, sunlight, mapTime } from '../../world/ephemeris.ts'
  import { period, canPlan } from '../../flight/maneuvers.ts'
  import { angle } from './model.ts'
  let { s, b }: { s: AppState; b: Body } = $props()
  const t = $derived(mapTime(s))
  const pos = $derived(coordinates(b, t, sunlight(s.bodies, b, t)))
  const rotation = $derived(spinPeriod(b))
  const showTrack = $derived(s.f?.b === b && canPlan(s.f) && s.grid)
</script>

<div class="worldClock">
  <div>
    <Icon i={Globe} size={15} />
    Rotation <b>{b.spin ? time(Math.round(rotation)) : 'Static'}</b>
  </div>
  <div>
    <Icon i={showTrack ? Orbit : Sun} size={15} />
    {#if showTrack && s.f}
      Turn per orbit<b>{angle(period(s.f) * b.spin)}</b>
    {:else}
      Solar longitude
      <b>
        {angle(pos.longitude)}
        {pos.longitude < 0 ? 'W' : 'E'}
      </b>
    {/if}
  </div>
</div>
