<script lang="ts">
  import { available } from '../../cooperative/protocol.ts'
  import { vesselStatus } from '../vessel-status.ts'
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import Progress from '../research/Progress.svelte'
  import FlightDeck from '../flight/FlightDeck.svelte'
  import {
    Footprints,
    Mountain,
    ClipboardList,
    ChevronUp,
    ChevronDown,
    Satellite,
    EyeOff,
    SlidersHorizontal,
  } from 'lucide'
  import Conditions from '../light/Conditions.svelte'
  import Warp from '../clock/Warp.svelte'
  import { systemDate } from '../clock/model.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { crewed } from '../../vehicle/parts.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import VehicleSummary from '../vehicle-summary/VehicleSummary.svelte'
  import { planetImage } from '../../render/worlds.ts'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const b = $derived(s.bodies[s.site])
  const stats = $derived(draftPerformance(s.config, b))
  const canExit = $derived(stats && crewed(s.config))
</script>

{#if !s.conditions && s.hangarFlights?.length > 0}<section class="padFleet panel">
    <ActionButton a="tracking" i={Satellite}>
      Fleet · {s.hangarFlights.length}
      <kbd>F</kbd>
    </ActionButton>
    {#each s.hangarFlights.slice(0, 3) as { id, name, mode, checkpoint } (id)}
      {@const body = s.bodies[checkpoint.flight.body]}
      <ActionButton a={'take-' + id} label={'Fly ' + name}>
        <img alt="" src={planetImage(body)} />
        <span>
          {name}
          <small>
            {body.name} · {mode === 'suspended' ? 'Paused' : vesselStatus[mode]}
          </small>
        </span>
      </ActionButton>
    {/each}
  </section>{/if}

<div class={'panel vehicle ' + (s.details ? 'expanded' : '')}>
  <VehicleSummary {s} {stats} />
  <ActionButton
    a="details"
    i={s.details ? ChevronUp : ChevronDown}
    label="Toggle specifications"
    class="toggle"
  />
</div>
{#if !s.details}
  <div class="padSetup">
    <Conditions {s} />
    <ActionButton a="flightPlan" class="openPlan group" i={ClipboardList}>Flight plan</ActionButton>
    <div class="padClock group">
      <span id="systemClock" title="System time">{systemDate(s.clock)}</span>
      <Warp {s} />
    </div>
  </div>
  <div class="padCareer">
    {#if s.career}<Progress {s} />{/if}
    {#if s.site === 2 && available(s.shared, 'fieldTrip')}<ActionButton
        a="fieldTrip"
        i={canExit ? Footprints : Mountain}
        class="fieldLink"
      >
        {canExit ? 'EVA on Terra' : 'Explore Terra'}
      </ActionButton>{/if}
  </div>{/if}

<div class="hudTools">
  <ActionButton a="controls" i={SlidersHorizontal} aria-pressed={!!s.controls} label="Camera controls" />
  <ActionButton a="cinema" i={EyeOff} label="Hide instruments · H" />
</div>
{#if s.controls}<div class="padZoom"><Zoom {s} /></div>{/if}
<FlightDeck {s} {moveStage} draft={stats} />
