<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { isArchived, type Vessel as Ship } from '../../fleet/registry.ts'
  import { Boxes, MapPin, Orbit, Radar, Rocket } from 'lucide'
  import { canPlan } from '../../flight/maneuvers.ts'
  import { canExchange } from '../../fleet/rendezvous.ts'
  import { measure, stats, system } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { dist, num, periapsis, time } from '../components/model.ts'
  import { vesselStatus } from '../vessel-status.ts'
  import { planetImage } from '../../render/worlds.ts'
  import { serial } from './model.ts'
  import Readout from './Readout.svelte'
  import FlightLog from './FlightLog.svelte'
  let { s, entry, active, now }: { s: AppState; entry: Ship; active: boolean; now: number } = $props()
  const { id, name, checkpoint, mode } = $derived(entry)
  const sameScale = $derived(checkpoint.scale === s.scale)
  const bodies = $derived(
    sameScale ? s.bodies : system(checkpoint.scale, checkpoint.rotation, checkpoint.offset),
  )
  const f = $derived(active && s.f ? s.f : { ...checkpoint.flight, b: bodies[checkpoint.flight.body] })
  const m = $derived(measure(f))
  const remaining = $derived(stats(f.stages).dv)
  const partner = $derived(
    !active &&
      sameScale &&
      mode === 'coast' &&
      s.f &&
      canPlan(s.f) &&
      !s.f.node &&
      f.b === s.f.b &&
      s.owned.find((ship) => ship.id === id),
  )
  const ended = $derived(isArchived(entry.mode))
  const elapsed = $derived(
    !active && !ended && mode !== 'suspended' && mode !== 'impact'
      ? Math.max(0, now - (entry.savedAt ?? now))
      : 0,
  )
  const orbital = $derived(f.orbit && !f.landed && !f.end)
  const canLocate = $derived(!ended && sameScale)
</script>

<div class="tsHero">
  <img src={planetImage(f.b)} alt="" />
  <small>
    Flight {serial(entry)} &nbsp; / &nbsp; {active ? 'Active' : vesselStatus[mode]}
  </small>
  <h2>{name}</h2>
  <div>
    <Icon i={f.landed ? MapPin : Orbit} size={16} />
    {f.b.name} &nbsp; · &nbsp; T+ {time(f.t + elapsed)}
  </div>
</div>
<div class="tsDetails">
  <div class="tsData">
    {#if orbital}
      <Readout label="Apoapsis">{dist(m.ap)}</Readout>
      <Readout label="Periapsis">{periapsis(m)}</Readout>
    {:else}
      <Readout label="Peak altitude">{dist(f.peak)}</Readout>
      <Readout label="Samples">{f.samples.length}</Readout>
    {/if}
    <Readout label="Δv left">{num(remaining)} m/s</Readout>
  </div>
  <div class="tsActions">
    {#if !ended}<ActionButton a={'take-' + id} class="primary" i={Rocket}>
        {active ? 'Back to flight' : 'Fly vessel'}
      </ActionButton>{/if}
    {#if partner}<ActionButton a={'visit-' + id} class="soft" i={Radar}>
        {canExchange(s.f, partner) ? 'Transfer fuel' : 'Rendezvous'}
      </ActionButton>{/if}
    {#if canLocate}<ActionButton a={'locate-' + id} i={Orbit} class="soft">Show on map</ActionButton>{/if}
    <ActionButton a={'repeat-' + id} class={ended ? 'primary' : 'soft'} i={Boxes}>Reuse design</ActionButton>
  </div>
  {#if !active && mode === 'impact'}<p class="tsNote">
      Impact course at {dist(m.alt)} altitude. Flight paused. Take control to brake, or resume from an earlier event.
    </p>{/if}
  {#if !ended && !active && mode === 'suspended'}<p class="tsNote">
      Flight paused. Take control to continue from this point.
    </p>{/if}
  {#if !sameScale}<p class="tsNote">
      This mission uses {checkpoint.scale === 'full' ? 'full size' : checkpoint.scale + '× scale'}. Its orbit
      is on a different map.
    </p>{/if}
  {#if mode === 'transit' && checkpoint.flight.transfer}<p class="tsNote">
      En route to {bodies[checkpoint.flight.transfer.target].name}. Guidance continues through approach and
      capture while you fly other vessels.
    </p>{/if}
  <FlightLog {entry} {s} />
</div>
