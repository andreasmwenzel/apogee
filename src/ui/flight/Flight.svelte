<script lang="ts">
  import { available } from '../../cooperative/protocol.ts'
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import { required } from '../../required.ts'
  import { Target, SlidersHorizontal, Flag, EyeOff, Orbit } from 'lucide'
  import FlightDeck from './FlightDeck.svelte'
  import { holdModes } from '../../flight/wheels.ts'
  import Clock from '../clock/Clock.svelte'
  import { canExchange, separation } from '../../fleet/rendezvous.ts'
  import { canDeployGear } from '../../flight/expedition.ts'
  import { canDock, approach } from '../../flight/docking.ts'
  import Surface from '../expedition/Surface.svelte'
  import LoadPanel from '../expedition/LoadPanel.svelte'
  import { cost } from '../../flight/maneuvers.ts'
  import { measure } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { num, dist, time } from '../components/model.ts'
  import { modes } from './model.ts'
  import Motion from './Motion.svelte'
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
      ? ''
      : (f.node?.armed ? 'Burn' : 'Node') +
          (f.t > burnTime ? ' T+' : ' T−') +
          time(Math.ceil(Math.abs(burnTime - f.t))) +
          ' · Δv ' +
          num(remaining, 1) +
          ' m/s',
  )
  const hold = $derived(f.hold || (f.align ? 'prograde' : 'free'))
  const partner = $derived(s.owned?.find((o) => canExchange(f, o)))
</script>

{#if f.landed}<Surface {s} />{:else}
  <Clock {s} />
  {#if s.shared && (s.shared.pilots.length || s.shared.reason || f.end)}
    <ActionButton class="crewTrack group" a="room">
      {f.end || s.shared.pilots[0] || s.shared.reason}
    </ActionButton>
  {/if}
  {#if s.shared && s.companions?.length}
    <div class="crewCamera group">
      <ActionButton a="camera-own" aria-pressed={!s.shared.camera}>My rocket</ActionButton>
      <ActionButton a="camera-group" aria-pressed={s.shared.camera === 'group'}>Group view</ActionButton>
      {#each s.companions as peer}
        {#if !peer.pad && peer.b === f.b}
          <ActionButton
            a={'camera-' + peer.id}
            aria-pressed={s.shared.camera === peer.id}
            label={'Follow pilot ' + peer.id.slice(5)}
          >
            P{peer.id.slice(5)}{peer.stale ? ' · Stale' : ''}
          </ActionButton>
        {/if}
      {/each}
      {#if s.shared.station && s.shared.host}
        <ActionButton a="releaseStation" class="primary" disabled={!s.shared.station.armed}>
          {#if s.shared.station.kind === 'impacts'}
            {s.shared.station.armed
              ? 'Trigger three impacts'
              : 'Incoming tanks · ' + s.shared.station.remaining}
          {:else if s.shared.station.kind === 'entry'}
            P{s.shared.station.owner} · {s.shared.station.armed
              ? 'Break apart ship'
              : s.shared.station.remaining
                ? 'Staging · ' + s.shared.station.remaining
                : 'Sequence ended'}
          {:else}
            P{s.shared.station.owner} · {s.shared.station.armed
              ? s.shared.station.kind === 'descent'
                ? 'Detonate station'
                : 'Break apart station'
              : s.shared.station.remaining
                ? 'Separating'
                : 'Core released'} · {s.shared.station.remaining}
          {/if}
        </ActionButton>
      {/if}
      <ActionButton a="crewTags" aria-pressed={s.shared.tags} label="Toggle pilot labels">Tags</ActionButton>
    </div>
    {#if s.shared.tags}
      {#each s.companions as peer}
        <span id={'tag-' + peer.id} class="pilotTag" hidden></span>
      {/each}
      <span id={'tag-crew-' + s.shared.pad} class="pilotTag" hidden></span>
    {/if}
  {/if}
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
  <div class="panel guidance" class:compact={!s.controls && !status && !port && !f.docked && !f.capsule}>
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
      </div>{:else}
      {#if f.capsule}<LoadPanel {f} />{/if}
      {#if status}<small id="tip" class="activeGuidance">{status}</small>{:else}<Motion {f} {m} />{/if}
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
        </ActionButton>{/if}
      {#if canDeployGear(f)}<ActionButton a="gear" i={Flag} class="soft wide">
          {f.gear ? 'Retract gear' : 'Deploy gear'}
        </ActionButton>{/if}
      {#if port}
        <small class="portReadout">
          Meridian · {dist(port.distance)}<br />Relative {num(port.speed, 2)} m/s<br />Closing {num(
            port.closing,
            2,
          )} m/s
        </small>
        {#if !target && !f.node}<ActionButton a="untarget" class="soft wide">Clear target</ActionButton>{/if}
      {:else if available(s.shared, 'dock') && canDock(f)}<ActionButton
          a="visit-meridian"
          class="soft wide"
          i={Target}
        >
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
            class={hold === k ? 'on' : ''}
          >
            {modes[k].label}
          </ActionButton>
        {/each}
      </div>
    {/if}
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

<style>
  .crewCamera {
    position: absolute;
    top: calc(var(--edge) + 3.5em);
    left: var(--edge);
    pointer-events: auto;
    max-width: 34vw;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
  }
  .pilotTag {
    position: absolute;
    transform: translate(-50%, -100%);
    color: var(--ap-ready);
    font: 600 12px var(--mono);
    white-space: nowrap;
    background: #061526ce;
    border-radius: 5px;
    padding: 4px 7px;
    pointer-events: none;
  }

  :global(.crewTrack) {
    position: absolute;
    top: 14%;
    left: 50%;
    transform: translateX(-50%);
    max-width: 60vw;
    pointer-events: auto;
    color: var(--ap-ready);
  }
</style>
