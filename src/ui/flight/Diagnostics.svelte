<script lang="ts">
  import ImpactControls from './ImpactControls.svelte'
  import type { ImpactSettings } from '../../flight/impact-settings.ts'
  import { canDevelop, type AppState } from '../../app/profile.ts'
  import { X, ArrowUpRight, Orbit, MoveUp, Wind, Gauge, Navigation2 } from 'lucide'
  import LoadPanel from '../expedition/LoadPanel.svelte'
  import { relative } from '../../flight/rotation.ts'
  import { measure, rad } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Row from '../components/Row.svelte'
  import { periapsis, num, dist } from '../components/model.ts'
  let {
    s,
    span,
    impacts,
    downloadHistory,
    tune,
  }: {
    downloadHistory: () => void
    s: AppState
    span: number
    impacts?: ImpactSettings
    tune: (v: ImpactSettings) => void
  } = $props()
  const f = $derived(s.f)
  const b = $derived(f?.b || s.bodies[s.view === 'map' ? s.selected : s.site])
  const m = $derived(f && measure(f))
</script>

<div class="debugPanel panel">
  <div class="title">
    <strong>{canDevelop(s) ? 'Developer tools' : 'Telemetry'} · {b.name}</strong>
    <ActionButton a="telemetry" label="Close telemetry" i={X} />
  </div>
  {#if canDevelop(s)}<ImpactControls
      {downloadHistory}
      shared={!!s.shared}
      value={impacts}
      {tune}
      count={f?.released?.filter((p) => p.hit == null).length ?? 0}
    />{/if}
  <Row i={Gauge} label="Gravity at surface">
    {num(b.gravity, 2)} m/s²
  </Row>
  {#if canDevelop(s)}{#if s.view === 'map'}<Row i={Orbit} label="Map span">
        {dist(span)}
      </Row>{:else}
      <Row i={Gauge} label="Camera zoom">
        {num(s.camera.zoom, 2)}×
      </Row>
      <Row i={Navigation2} label="Azimuth / tilt">
        {num(s.camera.azimuth / rad)}° / {num(s.camera.tilt / rad)}°
      </Row>
    {/if}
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
