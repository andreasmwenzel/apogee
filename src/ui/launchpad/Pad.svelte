<script lang="ts">
  import { vesselStatus } from '../vessel-status.ts'
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import Progress from '../research/Progress.svelte'
  import StageToggle from '../staging/StageToggle.svelte'
  import {
    Footprints,
    Mountain,
    Wrench,
    ClipboardList,
    ChevronUp,
    ChevronDown,
    MapPin,
    Rocket,
    Orbit,
    Satellite,
  } from 'lucide'
  import { flightModes } from '../../flight/coach.ts'
  import Conditions from '../light/Conditions.svelte'
  import { orbitTarget } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { num, dist } from '../components/model.ts'
  import { crewed } from '../../vehicle/parts.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import VehicleSummary from '../vehicle-summary/VehicleSummary.svelte'
  import { planetImage } from '../../render/worlds.ts'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const b = $derived(s.bodies[s.site])
  const stats = $derived(draftPerformance(s.config, b))
  const canExit = $derived(stats && crewed(s.config))
</script>

<Conditions {s} />
{#if !s.count && !s.conditions}<StageToggle {s} {moveStage} {stats} />{/if}
{#if !s.count && !s.conditions && s.hangarFlights?.length > 0}<section class="padFleet panel">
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

{#if !s.count}<ActionButton a="flightPlan" class="openPlan group" i={ClipboardList}>
    Flight plan
  </ActionButton>{/if}
<div class={'panel vehicle ' + (s.details ? 'expanded' : '')}>
  <div class="designation">
    <i></i>
    {s.career ? 'Career' : 'Sandbox'} / Vehicle
  </div>
  <VehicleSummary {s} {stats} />
  <ActionButton a="build" i={Wrench} label="Edit vehicle" class="soft wide" disabled={!!s.count}>
    Edit vehicle
  </ActionButton>
  <ActionButton
    a="details"
    i={s.details ? ChevronUp : ChevronDown}
    label="Toggle specifications"
    class="toggle"
  />
</div>
{#if !s.count && !s.details}<div class={'padCareer' + (s.career ? '' : ' free')}>
    {#if s.career}<Progress {s} />{/if}
    {#if s.site === 2}<ActionButton a="fieldTrip" i={canExit ? Footprints : Mountain} class="fieldLink">
        {canExit ? 'EVA on Terra' : 'Explore Terra'}
      </ActionButton>{/if}
  </div>{/if}
{#if !s.count && !s.career}<ActionButton a="flightPlan" class="objective" label="Flight plan">
    <Icon i={Orbit} size={23} />
    <span>
      <small>{Object.entries(flightModes).find(([key]) => key === s.pilot)?.[1]}</small>
      {s.pilot === 'manual'
        ? b.H
          ? 'Atmosphere · ' + dist(b.H)
          : 'Gravity · ' + num(b.gravity, 2) + ' m/s²'
        : b.name + ' orbit · ' + dist(orbitTarget(b, s.config))}
    </span>
  </ActionButton>{/if}
<div class="dock">
  <ActionButton a="map" label="Choose launch site" class="location">
    <img src={planetImage(b)} alt="" />
    <span>
      <strong>
        {b.name}
        <Icon i={ChevronDown} size={16} />
      </strong>
      <small>
        <Icon i={MapPin} size={14} />
        {b.id === 2 ? 'Meridian Spaceport' : b.name + ' Outpost'}
      </small>
    </span>
  </ActionButton>
  {#if !stats}<ActionButton a="build" i={Wrench} class="primary launch">
      Assembly
    </ActionButton>{:else}{#if s.count}<ActionButton a="cancel" class="soft launch">
        Cancel launch
      </ActionButton>{:else}<ActionButton
        a="launch"
        label="Launch"
        i={Rocket}
        size={24}
        class="primary launch"
        disabled={stats.ratio <= 1}
      >
        Launch <kbd>SPACE</kbd>
      </ActionButton>{/if}{/if}
  <Zoom {s} />
</div>
{#if s.count > 0}{#key Math.ceil(s.count / 60)}<div class="counter">
      {Math.ceil(s.count / 60)}
    </div>{/key}{/if}
