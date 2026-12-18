<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import { required } from '../../required.ts'
  import { Target, SlidersHorizontal, ChevronDown, ChevronUp, EyeOff, Orbit } from 'lucide'
  import FlightDeck from './FlightDeck.svelte'
  import { holdModes } from '../../flight/wheels.ts'
  import Clock from '../clock/Clock.svelte'
  import { canExchange, separation } from '../../fleet/rendezvous.ts'
  import { canDock, approach } from '../../flight/docking.ts'
  import FlightActions from '../expedition/FlightActions.svelte'
  import Surface from '../expedition/Surface.svelte'
  import LoadPanel from '../expedition/LoadPanel.svelte'
  import { manualCue } from '../../flight/coach.ts'
  import { cost } from '../../flight/maneuvers.ts'
  import { measure } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { num, dist, time } from '../components/model.ts'
  import { transferStatus, modes, assistTip } from './model.ts'
  import Motion from './Motion.svelte'
  import PilotCue from './PilotCue.svelte'
  import RocketRcs from './RocketRcs.svelte'
  import WheelControl from './WheelControl.svelte'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const f = $derived(required(s.f))
  const m = $derived(measure(f))
  const port = $derived(f.dock && !f.docked ? approach(f) : null)
  const target = $derived(f.manualBurn)
  const burnTime = $derived(target?.at ?? f.node?.at)
  const remaining = $derived(target ? Math.hypot(target.x, target.y, target.z) : f.node ? cost(f.node) : 0)
  const status = $derived(
    burnTime == null
      ? transferStatus(f)
      : (f.node?.armed ? 'Burn' : 'Node') +
          (f.t > burnTime ? ' T+' : ' T−') +
          time(Math.ceil(Math.abs(burnTime - f.t))) +
          ' · Δv ' +
          num(remaining, 1) +
          ' m/s',
  )
  const hold = $derived(f.hold || (f.align ? 'prograde' : 'free'))
  const partner = $derived(s.owned?.find((o) => canExchange(f, o)))
  const cue = $derived(s.pilot === 'coach' && manualCue(f, m))
  const director = $derived(!f.capsule && (s.director || s.pilot === 'assist' || f.auto))
</script>

{#if f.landed}<Surface {s} />{:else}
  <Clock {s} />
  {#if partner}
    <span class="shipTag" id="ownTag">
      {s.name}
      <small>In control</small>
    </span>
    <ActionButton class="shipTag" id="otherTag" a={'take-' + partner.id} label={'Fly ' + partner.name}>
      {partner.name}
      <small>{dist(separation(f, partner.at(f.t)).range)} · Switch</small>
    </ActionButton>
  {/if}
  <div class="panel guidance">
    {#if f.docked}<div class="controlMode">
        <div class="status">
          <i></i>
          Meridian station
        </div>
        <h3>Docked</h3>
        <small>Depot · {num(f.stationFuel ?? 0)} kg remaining</small>
        <ActionButton
          a="refuel"
          class="soft wide"
          disabled={!f.stationFuel || !f.stages.some((t) => t.fuel < t.full - 1)}
        >
          Transfer fuel
        </ActionButton>
        <ActionButton a="undock" class="primary wide">Undock</ActionButton>
      </div>{:else}{#if f.guidance}<div class="controlMode">
          <div class="status">
            <i></i>
            Flight director
          </div>
          <h3>{f.guidance}</h3>
          <small id="tip">
            {f.gear ? 'Landing gear deployed' : 'Target · Terra'}
          </small>
          <ActionButton class="soft wide" a="abort">Take control</ActionButton>
        </div>{:else}
        {#if f.capsule}<LoadPanel {f} />{/if}
        {#if (!s.career || f.orbit) && !f.capsule && s.pilot !== 'assist' && !f.auto && !f.transfer && !f.node && !target && !port}<ActionButton
            a="director"
            i={Target}
            aria-expanded={director}
          >
            Flight director <Icon i={director ? ChevronUp : ChevronDown} size={14} />
          </ActionButton>{/if}
        {#if !s.career && director && !f.transfer && !f.node && !target && !port}<ActionButton
            a="auto"
            i={Target}
            label="Toggle orbit assist"
            class={f.auto ? 'on' : ''}
          >
            Orbit assist <b>{f.auto ? 'ON' : 'OFF'}</b>
          </ActionButton>{/if}
        {#if cue && !target && !port}<PilotCue {cue} {f} />{:else}{#if status || f.auto}<small
              id="tip"
              class="activeGuidance"
            >
              {status || assistTip(f)}
            </small>{:else}<Motion {f} {m} />{/if}{/if}
        {#if partner}<ActionButton a={'visit-' + partner.id} class="primary wide" i={Orbit}>
            Transfer fuel
          </ActionButton>{/if}
        {#if target}
          <ActionButton a="finishBurn" class="soft wide" disabled={!!f.throttle} i={Orbit}>
            {target.next && f.orbit ? 'Next node' : 'Finish burn'}
          </ActionButton>
          {#if target.next}<ActionButton a="removeNode" class="soft wide">Discard plan</ActionButton>{/if}
        {:else if f.node}<ActionButton a={f.node.armed ? 'disarm' : 'map'} class="soft wide" i={Orbit}>
            {f.node.armed ? 'Cancel burn' : 'Edit maneuver'}
          </ActionButton>{:else}{#if f.transfer}<ActionButton a="abort" class="soft wide">
              Stop guidance
            </ActionButton>{:else}{#if director && f.orbit && !f.auto && f.b.children.length && f.b.id}<ActionButton
                a="moons"
                i={Orbit}
                class="soft wide"
              >
                Explore moons
              </ActionButton>{/if}{/if}{/if}
        <FlightActions {f} {director} />
        {#if port}
          <small class="portReadout">
            Meridian · {dist(port.distance)}<br />Relative {num(port.speed, 2)} m/s<br />Closing {num(
              port.closing,
              2,
            )} m/s
          </small>
          {#if !target && !f.node}<ActionButton a="untarget" class="soft wide">
              Clear target
            </ActionButton>{/if}
        {:else if canDock(f)}<ActionButton a="visit-meridian" class="soft wide" i={Target}>
            Plan docking
          </ActionButton>{/if}
        {#if s.controls || f.wheels === false || (f.wheelCharge ?? 1) < 0.15}<WheelControl
            {f}
            paused={s.pause}
          />{/if}
        <div class={'sas ' + (s.controls ? 'open' : '')}>
          {#each holdModes as k}
            <ActionButton
              a={'hold-' + k}
              i={modes[k].icon}
              label={modes[k].label}
              class={!f.auto && !f.transfer && hold === k ? 'on' : ''}
            >
              {modes[k].label}
            </ActionButton>
          {/each}
        </div>
      {/if}{/if}
  </div>
  <RocketRcs {f} paused={s.pause} />
  <div class="hudTools">
    <ActionButton a="controls" i={SlidersHorizontal} aria-pressed={!!s.controls} label="Flight controls" />
    <ActionButton
      a="cinema"
      i={EyeOff}
      label={f.rcs ? 'Hide instruments · Shift H' : 'Hide instruments · H'}
    />
  </div>
  <div class={'flightZoom ' + (s.controls ? 'open' : '')}>
    <Zoom {s} />
  </div>
  <FlightDeck {s} {moveStage} {m} />
{/if}
