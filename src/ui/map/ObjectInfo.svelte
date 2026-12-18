<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import type { MapObject } from '../../map/sandbox.ts'
  import { Satellite, RadioTower, Rocket, Timer, Radio, MoveDown } from 'lucide'
  import { canDock } from '../../flight/docking.ts'
  import { orbitReadout } from '../../map/sandbox.ts'
  import { Orbit, Globe2, MoveUp, Navigation } from 'lucide'
  import { rad } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Row from '../components/Row.svelte'
  import Icon from '../components/Icon.svelte'
  import { dist, num, time } from '../components/model.ts'
  import { periodGap } from '../../progress/program.ts'
  let { object, flight }: { object: MapObject; flight: Flight | null } = $props()
  const gap = $derived(
    object.kind === 'pilot' && object.duration != null
      ? periodGap(flight, { b: object.b, duration: object.duration })
      : Infinity,
  )
  const m = $derived(orbitReadout(object))
  const kind = $derived(
    object.id === 'active' ? 'Active vehicle' : object.owned ? 'My fleet · ' + object.mode : object.kind,
  )
  const rate = $derived(object.rate === 0 ? 'Paused' : num(object.rate ?? 1) + '×')
  const icon = $derived(
    {
      pilot: Radio,
      ship: Rocket,
      station: RadioTower,
      asteroid: Orbit,
      debris: Orbit,
      relay: Satellite,
      probe: Satellite,
    }[object.kind],
  )
</script>

<div class="planetInfo craftInfo">
  <Icon i={icon} size={28} />
  <div>
    <h1>{object.name}</h1>
    <small>
      {kind === 'pilot' ? 'Live orbit · ' + rate : kind} · {object.b.name}
    </small>
  </div>
</div>
<div class="objectData">
  <Row i={MoveUp} label="Altitude">
    {dist(m.alt)}
  </Row>
  {#if object.kind === 'pilot' || (object.owned && object.mode !== 'surface')}
    <Row i={MoveUp} label="Apoapsis">
      {dist(m.ap)}
    </Row>
    <Row i={MoveDown} label="Periapsis">
      {dist(m.pe)}
    </Row>
  {/if}
  <Row i={Navigation} label="Speed">
    {num(m.v)} m/s
  </Row>
  {#if m.duration}<Row i={Timer} label="Period">
      {time(m.duration)}
    </Row>{/if}
  <Row i={Orbit} label="Inclination">
    {num(m.inclination / rad, 1)}°
  </Row>
</div>
{#if Number.isFinite(gap)}<div class="periodGap">
    {gap <= 0.01 ? 'In sync' : 'Period difference'} · {num(gap * 100, 2)}%
  </div>{/if}
{#if object.id === 'meridian' && flight && canDock(flight)}
  <ActionButton class="primary wide" i={Navigation} a="visit-meridian">Plan docking</ActionButton>
{/if}
{#if object.owned}<ActionButton class="primary wide" i={Rocket} a={'take-' + object.id}>
    Fly this craft
  </ActionButton>{/if}
<ActionButton a={'inspect-' + object.b.id} i={Globe2} class="wide soft">
  View {object.b.name}
</ActionButton>
