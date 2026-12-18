<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { RotateCcw, Play, Pause } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { time } from '../components/model.ts'
  import OrbitPanel from '../light/OrbitPanel.svelte'
  import SunStatus from '../light/SunStatus.svelte'
  import Warp from './Warp.svelte'
  import { systemDate } from './model.ts'
  let { s }: { s: AppState } = $props()
</script>

{#if s.f}
  <div class="flightBar group">
    {#if s.shared}<ActionButton a="room" label="Shared flight crew">
        {s.shared.name} · {s.fleet.count} crew
      </ActionButton>{:else}<ActionButton
        a="pause"
        i={s.pause ? Play : Pause}
        label={s.pause ? 'Resume' : 'Pause'}
      />{/if}
    <span id="clock">T+ {time(s.f.t)}</span>
    {#if !s.f.eva}<Warp {s} />{/if}
    <SunStatus {s} />
    {#if !s.shared && !s.f.fieldTrip}<ActionButton a="revert" i={RotateCcw} label="Revert flight" />{/if}
  </div>
  <OrbitPanel {s} />
{:else}
  <div class="flightBar groundClock group">
    <span id="systemClock" title="System time">{systemDate(s.clock)}</span>
    <Warp {s} />
  </div>
{/if}
