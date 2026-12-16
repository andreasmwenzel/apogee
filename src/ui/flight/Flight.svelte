<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import { required } from '../../required.ts'
  import {
    Target,
    SlidersHorizontal,
    ChevronDown,
    ChevronUp,
    EyeOff,
    Orbit,
    ChevronLeft,
    ChevronRight,
    Undo2,
    Redo2,
  } from 'lucide'
  import { holdModes } from '../../flight/wheels.ts'
  import StageControls from '../staging/StageControls.svelte'
  import Clock from '../clock/Clock.svelte'
  import { canExchange, separation } from '../../fleet/rendezvous.ts'
  import { canDock, range } from '../../flight/docking.ts'
  import FlightActions from '../expedition/FlightActions.svelte'
  import Surface from '../expedition/Surface.svelte'
  import LoadPanel from '../expedition/LoadPanel.svelte'
  import { manualCue } from '../../flight/coach.ts'
  import { relative } from '../../flight/rotation.ts'
  import { terrainAt } from '../../world/surface.ts'
  import { measure, rad, stats } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { periapsis, num, dist, time } from '../components/model.ts'
  import { transferStatus, modes, assistTip } from './model.ts'
  import StageList from './StageList.svelte'
  import Motion from './Motion.svelte'
  import PilotCue from './PilotCue.svelte'
  import RocketRcs from './RocketRcs.svelte'
  import WheelControl from './WheelControl.svelte'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const f = $derived(required(s.f))
  const m = $derived(measure(f))
  const status = $derived(
    f.node ? (f.node.armed ? 'Burn' : 'Node') + ' in ' + time(Math.ceil(f.node.at - f.t)) : transferStatus(f),
  )
  const hold = $derived(f.hold || (f.align ? 'prograde' : 'free'))
  const partner = $derived(s.owned?.find((o) => canExchange(f, o)))
  const cue = $derived(s.pilot === 'coach' && manualCue(f, m))
  const director = $derived(!f.capsule && (s.director || s.pilot === 'assist' || f.auto))
  const surface = $derived(m.alt < f.b.H || f.gear)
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
  <div class="panel instruments">
    <div class="status">
      <i></i>
      <span id="phase">
        {f.b.name} / {f.phase}
      </span>
    </div>
    <div class="readings">
      <div>
        <small>{f.gear ? 'Radar alt' : 'Altitude'}</small>
        <strong id="alt">{dist(m.alt - (f.gear ? terrainAt(f.b, m, f.t) : 0))}</strong>
      </div>
      <div>
        <small>{surface ? 'Surface' : 'Orbital'} speed</small>
        <strong id="speed">{num(surface ? relative(f).v : m.v)} m/s</strong>
      </div>
    </div>
    <ActionButton class="quickOrbit" a="telemetry" label="Flight telemetry · V" aria-expanded={!!s.debug}>
      <span>
        Ap <b>{dist(m.ap)}</b>
      </span>
      <span>
        Pe <b>{periapsis(m)}</b>
      </span>
      <Icon i={s.debug ? ChevronUp : ChevronDown} size={14} />
    </ActionButton>
  </div>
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
            {f.dock ? 'Meridian · ' + dist(range(f)) : f.gear ? 'Landing gear deployed' : 'Target · Terra'}
          </small>
          <ActionButton class="soft wide" a="abort">Take control</ActionButton>
        </div>{:else}
        {#if f.capsule}<LoadPanel {f} />{/if}
        {#if !f.capsule && s.pilot !== 'assist' && !f.auto && !f.transfer && !f.node}<ActionButton
            a="director"
            i={Target}
            aria-expanded={director}
          >
            Flight director <Icon i={director ? ChevronUp : ChevronDown} size={14} />
          </ActionButton>{/if}
        {#if director && !f.transfer && !f.node}<ActionButton
            a="auto"
            i={Target}
            label="Toggle orbit assist"
            class={f.auto ? 'on' : ''}
          >
            Orbit assist <b>{f.auto ? 'ON' : 'OFF'}</b>
          </ActionButton>{/if}
        {#if cue}<PilotCue {cue} {f} />{:else}{#if status || f.auto}<small id="tip" class="activeGuidance">
              {status || assistTip(f)}
            </small>{:else}<Motion {f} {m} />{/if}{/if}
        {#if partner}<ActionButton a={'visit-' + partner.id} class="primary wide" i={Orbit}>
            Transfer fuel
          </ActionButton>{/if}
        {#if f.node}<ActionButton a={f.node.armed ? 'disarm' : 'map'} class="soft wide" i={Orbit}>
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
        {#if director && canDock(f)}<ActionButton a="dock" class="soft wide" i={Target}>
            Dock at Meridian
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
  <div class={f.docked ? 'flightDeck recovery' : f.capsule ? 'flightDeck unpowered' : 'flightDeck'}>
    <div class="panel throttle">
      <label for="power">
        Throttle <b id="percent">{num(f.throttle * 100)}%</b>
      </label>
      <input type="range" min="0" max="100" id="power" value={Math.round(f.throttle * 100)} />
      <div>
        <ActionButton a="cut" class="soft">
          Cut <kbd>X</kbd>
        </ActionButton>
        <ActionButton a="max" class="soft">
          Full <kbd>Z</kbd>
        </ActionButton>
      </div>
      <small>
        Available Δv <b>{num(stats(f.stages).dv)} m/s</b>
      </small>
    </div>
    <div class={'attitude ' + (s.controls ? 'open' : '')}>
      <div class="angles">
        <span>
          Pitch <b id="pitch">{num(f.pitch / rad)}°</b>
        </span>
        <span>
          HDG <b>{String(Math.round(450 - f.yaw / rad) % 360).padStart(3, '0')}°</b>
        </span>
      </div>
      <canvas id="ball" width="416" height="416" aria-label="Navigation ball showing attitude and velocity"
      ></canvas>
      {#each [-1, 1] as d}
        <div class={'axis ' + (d === 1 ? 'right' : 'left')}>
          <ActionButton
            a={d === 1 ? 'rollR' : 'rollL'}
            i={d === 1 ? Redo2 : Undo2}
            label={d === 1
              ? f.rcs
                ? 'Roll right · O'
                : 'Roll right · L'
              : f.rcs
                ? 'Roll left · U'
                : 'Roll left · J'}
          >
            <kbd>{d === 1 ? (f.rcs ? 'O' : 'L') : f.rcs ? 'U' : 'J'}</kbd>
          </ActionButton>
          <ActionButton
            a={d === 1 ? 'cw' : 'ccw'}
            i={d === 1 ? ChevronRight : ChevronLeft}
            label={d === 1 ? 'Pitch right · D' : 'Pitch left · A'}
          >
            <kbd>{d === 1 ? 'D' : 'A'}</kbd>
          </ActionButton>
          <ActionButton a={d === 1 ? 'yawR' : 'yawL'} label={d === 1 ? 'Yaw right · E' : 'Yaw left · Q'}>
            Yaw <kbd>{d === 1 ? 'E' : 'Q'}</kbd>
          </ActionButton>
        </div>
      {/each}
    </div>
    <StageControls {s} {moveStage}>
      <StageList stack={f.stages} />
    </StageControls>
  </div>
{/if}
