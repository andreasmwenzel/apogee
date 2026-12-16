<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { X, ArrowUpRight, Orbit, MoveUp, Wind, Gauge, Navigation2 } from 'lucide'
  import LoadPanel from '../expedition/LoadPanel.svelte'
  import { relative } from '../../flight/rotation.ts'
  import { measure, rad } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Row from '../components/Row.svelte'
  import { periapsis, num, dist } from '../components/model.ts'
  let { s, span }: { s: AppState; span: number } = $props()
  const f = $derived(s.f)
  const b = $derived(f?.b || s.bodies[s.view === 'map' ? s.selected : s.site])
  const m = $derived(f && measure(f))
</script>

<div class="debugPanel panel">
  <div class="title">
    <strong>Debug · {b.name}</strong>
    <ActionButton a="debug" label="Close debug panel" i={X} />
  </div>
  <Row i={Gauge} label="Gravity at surface">
    {num(b.gravity, 2)} m/s²
  </Row>
  {#if s.view === 'map'}<Row i={Orbit} label="Map span">
      {dist(span)}
    </Row>{:else}
    <Row i={Gauge} label="Camera zoom">
      {num(s.camera.zoom, 2)}×
    </Row>
    <Row i={Navigation2} label="Azimuth / tilt">
      {num(s.camera.azimuth / rad)}° / {num(s.camera.tilt / rad)}°
    </Row>
  {/if}
  {#if f && m}
    {' '}
    <Row i={Wind} label="Surface speed">
      {num(relative(f).v, 1)} m/s
    </Row>
    <Row i={Orbit} label="Inertial speed">
      {num(m.v, 1)} m/s
    </Row>
    <section id="data">
      <Row i={ArrowUpRight} label="Apoapsis">
        {dist(m.ap)}
      </Row>
      <Row i={Orbit} label="Periapsis">
        {periapsis(m)}
      </Row>
      <Row i={MoveUp} label="Vertical">
        {num(m.vr)} m/s
      </Row>
      <Row i={Navigation2} label="Inclination">
        {m.horizontal < 0.05 ? '—' : num(m.inclination / rad, 1) + '°'}
      </Row>
      <Row i={Wind} label="Dynamic q">
        {num(f.q / 1000, 1)} kPa
      </Row>
      <Row i={Gauge} label="G-load">
        {num(f.gLoad, 1)} g
      </Row>
      {#if !f.capsule}<LoadPanel {f} />{/if}
    </section>
  {/if}
</div>
