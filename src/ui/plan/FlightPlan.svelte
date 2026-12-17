<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { nameOf } from '../staging/model.ts'
  import { stageSequence, stageHardware } from '../../vehicle/staging.ts'
  import { flightModes } from '../../flight/coach.ts'
  import { Check, Save, Play, TriangleAlert, Wrench, FolderOpen } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { dist, num, time } from '../components/model.ts'
  import { parachutes, spine, partOf } from '../../vehicle/assembly.ts'
  import { complete } from '../../vehicle/parts.ts'
  import { orbitTarget } from '../../flight/sim.ts'
  import { performanceAt } from '../../flight/propulsion.ts'
  import Options from './Options.svelte'
  import Trace from './Trace.svelte'
  let { s }: { s: AppState } = $props()
</script>

{#if !complete(s.config)}
  <h3>Saved designs</h3>
  {#if !s.blueprints.length}<p>No saved designs</p>{/if}
  <div class="files">
    {#each s.blueprints as v, i}
      <ActionButton a={'recall-' + i} i={FolderOpen}>
        {v.name}
      </ActionButton>
    {/each}
  </div>
  <ActionButton class="soft wide" a="toWorkshop" i={Wrench}>Assembly</ActionButton>
{:else}
  {@const c = s.config}
  {@const b = s.bodies[s.site]}
  {@const p = performanceAt(c, b)}
  {@const pack = parachutes(c)
    .map((m) => (m.copies > 1 ? m.copies + '× ' : '') + partOf(m).name)
    .join(' + ')}
  {@const sequence = stageSequence({ stages: p.stack, ...stageHardware(c) }, true)}
  {@const run = s.trial}
  {@const base = orbitTarget(b)}
  {@const vertical = s.career && s.lab.level < 3 && s.site === 2}

  <div class="blueprint">
    <span>{s.name}</span>
    <span>{b.name} departure</span>
  </div>
  <div class="planGrid">
    <section>
      <h3>01 &nbsp; Propulsion</h3>
      <div class="equipment">
        {spine(c)
          .map((n) => partOf(n).name)
          .join(' / ')}
      </div>
      <small class={!pack ? 'needed' : ''}>
        {pack
          ? spine(c)[0].separator == null
            ? pack + ' · Full stack attached'
            : pack + ' · Stage to deploy'
          : 'No parachute fitted'}
      </small>
      <p>Main stack propellant</p>
      <Options name="fill" values={[50, 75, 100].map((n) => [n, n + '%'])} current={c.fill ?? 100} />
      {#if p.stack[0].airStart !== undefined}
        {#if p.stack[0].feed}
          <p>Radial crossfeed · {p.stack[0].copies} side tanks</p>
          <Options
            name="feed"
            values={[
              ['outer', 'Outer first'],
              ['together', 'Together'],
              ['core', 'Core first'],
              ['closed', 'Closed'],
            ]}
            current={p.stack[0].feed}
          />
          <small>
            {#if p.stack[0].feed === 'closed'}
              Each engine draws from its own stack. The radial joints block fuel.
            {:else if p.stack[0].feed === 'together'}
              All tanks lose the same fraction of their fuel and empty together.
            {:else if p.stack[0].feed === 'core'}
              All engines draw from the core first. Dropping the side tanks can leave the core empty.
            {:else}
              All engines drain the side tanks evenly, then draw from the core until separation.
            {/if}
          </small>
        {/if}
        <p>Core ignition</p>
        <Options
          name="ignite"
          values={[
            [0, 'At liftoff'],
            [1, 'At separation'],
          ]}
          current={c.airStart && (c.earlyCore || p.stack[1].split) ? null : Number(!!c.airStart)}
        />
        {#if c.airStart && (c.earlyCore || p.stack[1].split)}<small>
            Custom ignition · {c.earlyCore ? 'Before separation' : 'Separate step after release'}
          </small>{/if}
      {/if}
      <div class="planStats">
        <span>
          Lift TWR<b class={p.ratio <= 1 ? 'bad' : ''}>{num(p.ratio, 2)}</b>
        </span>
        <span>
          Mass<b>{num(p.mass / 1000, 1)} t</b>
        </span>
        <span>
          Vacuum Δv<b>{num(p.dv)} m/s</b>
        </span>
      </div>
      <h3>02 &nbsp; Ascent</h3>
      {#if vertical}<p>Atmosphere · {dist(b.H)}</p>{:else}
        <p>Target apoapsis</p>
        <Options name="height" values={[1, 1.5, 2].map((n) => [n, dist(n * base)])} current={c.target ?? 1} />
      {/if}
      <p>Flight control</p>
      <Options name="pilot" values={Object.entries(flightModes)} current={s.pilot} />
      <small>
        {{
          manual: 'Direct control · No flight cues',
          coach: 'Manual control with Terra ascent cues',
          assist: 'Automatic steering, throttle and staging',
        }[s.pilot]}
      </small>
      <ActionButton a="rehearse" class="soft wide" i={Play}>
        {vertical ? 'Vertical test' : 'Rehearse ascent'}
      </ActionButton>
    </section>
    <section>
      <h3>03 &nbsp; {run ? 'Rehearsal' : 'Manual staging'}</h3>
      {#if run?.warning}<p class="caution">
          <Icon i={TriangleAlert} />
          {run.warning}
        </p>{/if}
      {#if run && 'samples' in run && run.samples.length > 0}
        <Trace {run} />
        <div class="runLegend">
          <span>Altitude</span>
          <span>
            {vertical ? 'Atmosphere' : 'Target'}
            {dist(run.target)}
          </span>
        </div>
        <ol>
          {#each run.steps as step}
            <li>
              <time>{time(step.t).slice(3)}</time>
              {step.name}
              <b>{dist(step.alt)}</b>
            </li>
          {/each}
        </ol>
        <div class="planStats">
          <span>
            Peak q<b>{num(run.peakQ / 1000, 1)} kPa</b>
          </span>
          <span>
            {vertical ? 'Apogee' : 'Pe'}
            <b>
              {vertical ? dist(run.ap ?? 0) : run.pe == null || run.pe < 0 ? 'Suborbital' : dist(run.pe)}
            </b>
          </span>
          <span>
            Δv left<b>{num(run.steps.at(-1)?.dv ?? 0)} m/s</b>
          </span>
        </div>
        <small>
          {vertical
            ? 'Full thrust · Vertical flight · Separation at burnout'
            : 'Simulation with orbit assist. Actual times depend on your inputs.'}
        </small>
      {:else}
        <ol>
          {#each sequence as group, i}
            <li>
              <time>{String(sequence.length - i - 1).padStart(2, '0')}</time>
              {group.length ? group.map(nameOf).join(' + ') : 'Empty · skipped'}
            </li>
          {/each}
        </ol>
        <small>
          {vertical
            ? 'Vertical test estimates peak altitude and burn times without launching.'
            : 'Rehearse to check staging, coast time and the propellant left for maneuvers. The test uses a separate vehicle.'}
        </small>
      {/if}
      {#if p.ratio <= 1 && !run}<p class="caution">
          TWR must exceed 1. Lighten the stack or ignite more engines at liftoff.
        </p>{/if}
      <h3>Saved designs</h3>
      <div class="files">
        {#each s.blueprints as v, i}
          <ActionButton a={'recall-' + i} i={FolderOpen}>
            {v.name}
            <small>{num(performanceAt(v.config, b).mass / 1000, 1)} t</small>
          </ActionButton>
        {/each}
      </div>
      <ActionButton class="soft wide" a="storeDesign" i={Save}>Save a copy</ActionButton>
    </section>
  </div>
  <div class="planActions">
    <ActionButton a="toWorkshop" i={Wrench}>Assembly</ActionButton>
    <ActionButton a="acceptPlan" class="primary" i={Check}>To launchpad</ActionButton>
  </div>
{/if}
