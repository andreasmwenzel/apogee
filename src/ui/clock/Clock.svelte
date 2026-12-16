<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { RotateCcw, Play, Pause, FastForward } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { time } from '../components/model.ts'
  import OrbitPanel from '../light/OrbitPanel.svelte'
  import SunStatus from '../light/SunStatus.svelte'
  import { frozen } from './model.ts'
  let { s }: { s: AppState } = $props()
</script>

{#if s.f}
  <div class="flightBar group">
    <ActionButton a="pause" i={s.pause ? Play : Pause} label={s.pause ? 'Resume' : 'Pause'} />
    <span id="clock">T+ {time(s.f.t)}</span>
    {#if !s.f.eva}<ActionButton a="warp" label="Cycle time warp" disabled={frozen(s.f)}>
        {s.warp}× <Icon i={FastForward} size={16} />
      </ActionButton>{/if}
    <SunStatus {s} />
    {#if !s.f.fieldTrip}<ActionButton a="revert" i={RotateCcw} label="Revert flight" />{/if}
  </div>
  <OrbitPanel {s} />
{/if}
