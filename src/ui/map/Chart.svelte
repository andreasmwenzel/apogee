<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { EditNode } from '../../app/controllers.ts'
  import { Lock, LockOpen, Satellite } from 'lucide'
  import { selectedObject } from '../../map/sandbox.ts'
  import { mapTime } from '../../world/ephemeris.ts'
  import WorldClock from '../light/WorldClock.svelte'
  import PreviewClock from '../light/PreviewClock.svelte'
  import { Grid2x2, Sun, ChevronDown, ChevronUp, PanelLeftClose, PanelLeftOpen } from 'lucide'
  import { tier } from '../../progress/program.ts'
  import { autoExecuteTier } from '../../progress/career.ts'
  import Maneuver from '../maneuver/Maneuver.svelte'
  import { routeEstimate } from '../../flight/routes.ts'
  import { canExchange, separation } from '../../fleet/rendezvous.ts'
  import { canPlan } from '../../flight/maneuvers.ts'
  import { Diamond, Orbit, Globe2, MoveUp, Wind, X, MapPin, Navigation, Compass, Focus } from 'lucide'
  import { planTransfer } from '../../flight/moon-transfer.ts'
  import { measure, rad } from '../../flight/sim.ts'
  import Clock from '../clock/Clock.svelte'
  import { transferStatus } from '../flight/model.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Row from '../components/Row.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { periapsis, dist, num } from '../components/model.ts'
  import { planetImage } from '../../render/worlds.ts'
  import Fleet from './Fleet.svelte'
  import ObjectInfo from './ObjectInfo.svelte'
  let { s, editNode }: { s: AppState; editNode: EditNode } = $props()
  const f = $derived(s.f)
  const b = $derived(s.bodies[s.selected])
  const parent = $derived(b.parent ? s.bodies[b.parent] : null)
  const traffic = $derived(s.traffic)
  const object = $derived(selectedObject(s, mapTime(s)))
  const pair = $derived(
    object?.owned && object.mode === 'coast' && f?.b === object.b && canPlan(f) && !f.node,
  )
  const plan = $derived(f && !object && b.id !== 0 && (planTransfer(f, b) || routeEstimate(f, b)))
  const m = $derived(f && measure(f))
</script>

{#if f?.node && s.editingNode}<Maneuver
    {f}
    automatic={tier(s) >= autoExecuteTier}
    edit={editNode}
    coached={s.pilot === 'coach'}
  />{:else}<div class={'panel mapInfo ' + (s.worldData ? 'showData ' : '') + (s.minimap ? 'folded' : '')}>
    <ActionButton
      a="inspector"
      i={s.minimap ? PanelLeftOpen : PanelLeftClose}
      class="inspector"
      label={s.minimap ? 'Show world inspector' : 'Hide world inspector'}
      aria-expanded={!s.minimap}
    >
      {s.minimap ? (object?.name ?? b.name) : null}
    </ActionButton>
    <div class="title">
      <h2>System map</h2>
      <ActionButton a="closeMap" i={X} label="Close map" />
    </div>
    <select aria-label="Focus world or vehicle" id="world" value={object?.id ?? b.id}>
      {#if f}<option value="active">{s.name} · Active vehicle</option>{/if}
      {#if s.fleet?.peers.length > 0}<optgroup label="Live pilots">
          {#each s.fleet.peers as o (o.id)}
            <option value={o.id}>
              {o.name} · {o.b.name}
            </option>
          {/each}
        </optgroup>{/if}
      {#if !!s.owned?.length}<optgroup label="My fleet">
          {#each s.owned as o}
            <option value={o.id}>
              #{o.number} · {o.name} · {o.b.name}
            </option>
          {/each}
        </optgroup>{/if}
      <optgroup label="Worlds">
        {#each s.bodies as p}
          <option value={p.id}>
            {p.name}
            {p.parent ? ' · ' + s.bodies[p.parent].name : ''}
          </option>
        {/each}
      </optgroup>
      <optgroup label="Orbital traffic">
        {#each traffic as o}
          <option value={o.id}>
            {o.name} · {o.b.name}
          </option>
        {/each}
      </optgroup>
    </select>
    {#if object}<ObjectInfo {object} flight={s.fleet?.sharing ? f : null} />{:else}
      <div class="planetInfo">
        <img src={planetImage(b)} alt="" />
        <div>
          <h1>{b.name}</h1>
          <small>{b.terrain}</small>
        </div>
      </div>
      <ActionButton
        a="worldData"
        class="worldData"
        i={s.worldData ? ChevronUp : ChevronDown}
        aria-expanded={!!s.worldData}
      >
        World data
      </ActionButton>
      <section>
        <Row i={Globe2} label="Radius">
          {dist(b.R)}
        </Row>
        <Row i={MoveUp} label="Gravity">
          {num(b.gravity / 9.80665, 2)} g
        </Row>
        <Row i={Wind} label="Atmosphere">
          {b.H ? dist(b.H) : 'None'}
        </Row>
        <Row i={Orbit} label={parent ? 'Orbits' : b.id ? 'Moons' : 'Planets'}>
          {parent?.name ?? b.children.length}
        </Row>
      </section>
      {#if b.id !== 0}<WorldClock {s} {b} />{/if}
      {#if b.id !== 0 && b.id !== 4}<ActionButton a="ground" class="groundView" i={MapPin}>
          {f?.b.id === b.id && canPlan(f) ? 'Show ground track' : 'Locate launch site'}
        </ActionButton>{/if}
      <div class="moons">
        {#each (parent || b).children as a}
          <ActionButton a={'inspect-' + a.id} class={'soft ' + (a === b ? 'on' : '')}>
            {a.name}
          </ActionButton>
        {/each}
      </div>
    {/if}
    <div class="trackingBar">
      <ActionButton
        a="follow"
        i={s.following !== null ? Lock : LockOpen}
        aria-pressed={s.following !== null}
        label={s.following !== null ? 'Release camera lock' : 'Follow selection'}
      >
        {s.following !== null ? 'Following' : 'Follow'}
      </ActionButton>
      <ActionButton a="traffic" i={Satellite} aria-pressed={s.showTraffic} label="Show orbital traffic">
        Traffic
      </ActionButton>
    </div>
    {#if pair && f && object}<ActionButton a={'visit-' + object.id} class="primary wide" i={Navigation}>
        {canExchange(
          f,
          s.owned.find((ship) => ship.id === object.id),
        )
          ? 'Transfer fuel'
          : 'Rendezvous'}{' '}
        · {dist(separation(f, object.state).range)}
      </ActionButton>{/if}
    {#if f && canPlan(f) && !pair}<ActionButton a="maneuver" i={Diamond} class="wide soft planButton">
        {f.node ? (f.node.armed ? 'Burn in progress' : 'Edit maneuver') : 'Add maneuver'}
      </ActionButton>{/if}
    {#if plan}<ActionButton a="transfer" class="primary wide" i={Orbit}>
        Transfer to {b.name}
      </ActionButton>{/if}
    {#if f?.transfer}
      <p id="progress">{transferStatus(f)}</p>
      <ActionButton a="abort" class="soft wide">Stop guidance</ActionButton>
    {/if}
    {#if f}<ActionButton
        a="track"
        class={pair || plan || f.transfer ? 'soft wide' : 'primary wide'}
        i={Navigation}
      >
        Track vehicle
      </ActionButton>{:else}{#if !object && b.id !== 0}<ActionButton
          a="site"
          class="primary wide"
          i={MapPin}
          disabled={b.id === 4}
        >
          {b.id === 4 ? 'No solid surface' : b.id === s.site ? 'Return to pad' : 'Launch from ' + b.name}
        </ActionButton>{/if}{/if}
    {#if s.fleet}<Fleet fleet={s.fleet} selected={s.objectId} />{/if}
  </div>{/if}
<div class="mapTools group">
  <ActionButton a="system" i={Orbit} label="Solar system">Solar system</ActionButton>
  <ActionButton a="near" i={Globe2} label="Planet view">Planet view</ActionButton>
  <ActionButton a="surface" i={Focus} label="Frame selected object" />
  <ActionButton
    a="grid"
    i={Grid2x2}
    label="Geographic grid, launch sites and ground track"
    aria-pressed={s.grid}
  />
  <ActionButton a="orientSol" i={Sun} label="Look toward Sol" class="sunMap">Sol</ActionButton>
  <ActionButton a="north" i={Compass} label="Reset map to top down" />
</div>
<div class="mapZoom">
  <Zoom {s} map />
</div>
{#if f && m}
  <Clock {s} />
  <div class="mapFlight group" id="orbital">
    Ap {dist(m.ap)} · Pe {periapsis(m)} · {num(m.inclination / rad, 1)}°
  </div>
{:else}<PreviewClock {s} />{/if}
