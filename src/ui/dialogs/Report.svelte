<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { required } from '../../required.ts'
  import { research } from '../../progress/career.ts'
  import { MoveUp, Flame, Gauge, Timer, Orbit } from 'lucide'
  import { num, time, dist } from '../components/model.ts'
  import TestReport from '../research/TestReport.svelte'
  import Row from '../components/Row.svelte'
  import ActionButton from '../components/ActionButton.svelte'
  let { s, speed = 0, first }: { s: AppState; speed?: number; first?: boolean } = $props()
  const f = $derived(required(s.f))
</script>

{#if first !== undefined && f.survey}
  <p>
    {f.survey.material} delivered to Terra. {first
      ? 'Research awarded · +25 science'
      : 'Sample already catalogued.'}
  </p>
  <section>
    <Row i={Timer} label="Mission time">{time(f.t)}</Row>
    <Row i={Gauge} label="Landing score">{f.survey.score} <small>/ 100</small></Row>
    <Row i={Orbit} label="Research balance">{s.science} <small>science</small></Row>
  </section>
  <ActionButton a="backToDeck" label="Expeditions" class="primary wide">Return to expeditions</ActionButton>
{:else if f.end}
  <p>{s.name} · {f.b.name} · T+ {time(f.t)}</p>
  <section>
    <Row i={MoveUp} label="Peak altitude">{dist(f.peak)}</Row>
    <Row i={Gauge} label="Final surface speed">{num(speed, 1)} <small>m/s</small></Row>
    <Row i={Flame} label="Peak temperature">{num(f.peakHeat)} <small>K</small></Row>
    <Row i={Gauge} label="Peak load">{num(f.peakG, 1)} <small>g</small></Row>
  </section>
  {#if f.touchdown?.legs}
    <p class="impactLog">
      {f.touchdown.outcome} · {f.touchdown.legs.first} contact · {num(f.touchdown.legs.peak / 1000, 0)} kN peak
      per foot
    </p>
  {/if}
  {#if f.touchdown?.damage?.length}<p class="impactLog">
      Strike speeds · {f.touchdown.damage.map((d) => d.name + ' (' + num(d.speed, 1) + ' m/s)').join(' → ')}
    </p>{/if}
  <div class="choices">
    <ActionButton a="restart" label="Return to launchpad" class="soft">Launchpad</ActionButton>
    <ActionButton a="retry" label="Retry launch" class="soft">Retry</ActionButton>
    <ActionButton a="revise" label="Return to assembly" class="primary">Edit vehicle</ActionButton>
  </div>
  {#if s.career}{@render researchReport(!!research(s.lab)?.ready)}{/if}
  <ActionButton a="afterCrash" label="Open fleet" class="soft wide">Fleet · F</ActionButton>
{:else}
  <p>{s.name} · {f.b.name}</p>
  <section>
    <Row i={Timer} label="Mission time">{time(f.t)}</Row>
    <Row i={Gauge} label="Touchdown">{num(f.touchdown?.speed ?? 0, 1)} <small>m/s</small></Row>
    <Row i={Flame} label="Peak temperature">{num(f.peakHeat)} <small>K</small></Row>
    <Row i={Orbit} label="Samples">{f.samples.length + (f.fieldSamples ?? 0)}</Row>
  </section>
  {#if f.testFlight}{@render researchReport(false)}{/if}
  <ActionButton a="restart" class="primary wide">Back to launchpad</ActionButton>
{/if}
{#snippet researchReport(ready: boolean)}
  <div id="testReport"><TestReport {f} /></div>
  <ActionButton a="researchAfterFlight" label="Research" class={'wide ' + (ready ? 'primary' : 'soft')}>
    Research · {s.lab.balance} science
  </ActionButton>
{/snippet}
