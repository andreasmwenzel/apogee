<script lang="ts">
  import { available } from '../../cooperative/protocol.ts'
  import type { AppState } from '../../app/profile.ts'
  import { required } from '../../required.ts'
  import { Footprints, Rocket, ShieldCheck, Save } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { num, time } from '../components/model.ts'
  import { afloat } from '../../world/terra.ts'
  import { crewed } from '../../vehicle/parts.ts'
  import Clock from '../clock/Clock.svelte'
  import { canRelaunch } from '../../flight/expedition.ts'
  import EvaHud from './EvaHud.svelte'
  let { s }: { s: AppState } = $props()
  const f = $derived(required(s.f))
  const water = $derived(afloat(f))
  const terra = $derived(f.b.id === 2)
</script>

<Clock {s} />
{#if f.eva}<EvaHud {s} />{:else}
  <div class="panel surfaceLog">
    <div class="status">
      <i></i>
      {water ? 'Splashdown' : f.capsule ? 'Recovery zone' : 'Touchdown'}
    </div>
    <h2>{f.b.name}</h2>
    <p>
      {f.b.terrain}
    </p>
    <div class="summaryLine">
      <small>Contact speed</small>
      <b>{num(f.touchdown?.speed ?? 0, 2)} m/s</b>
    </div>
    {#if f.touchdown?.suspension}<div class="summaryLine">
        <small>Suspension</small>
        <b>
          {num(f.touchdown.suspension.compression * 100)}% ·{' '}
          {num(f.touchdown.suspension.absorbed / 1000, 1)} kJ
        </b>
      </div>{/if}
    {#if f.touchdown?.legs}
      <div class="summaryLine">
        <small>{f.touchdown.outcome}</small><b>{num(Math.abs(f.touchdown.legs.travel), 2)} m drift</b>
      </div>
      <div class="summaryLine">
        <small>Stroke L / R</small><b>
          {num(f.touchdown.legs.left * 100, 0)} / {num(f.touchdown.legs.right * 100, 0)} cm
        </b>
      </div>
    {/if}
    {#if !!f.touchdown?.damage?.length}<div class="impactLog">
        Lost ·{' '}
        {f.touchdown.damage.map((d) => (d.copies > 1 ? d.copies + '× ' : '') + d.name).join(', ')}
      </div>{/if}
    <div class="summaryLine">
      <small>Mission time</small>
      <b>{time(f.t)}</b>
    </div>
    <div class="summaryLine">
      <small>Samples</small>
      <b>{f.samples.length + (f.fieldSamples ?? 0)}</b>
    </div>
    {#if !s.shared}<ActionButton a="program" class="soft wide" i={Save}>Mission control</ActionButton>{/if}
  </div>
  <div class="surfaceActions group">
    {#if available(s.shared, 'eva') && !water && crewed(f.config)}<ActionButton
        a="eva"
        class="soft"
        i={Footprints}
      >
        {terra ? 'Explore Terra' : 'Start EVA'}
      </ActionButton>{/if}
    {#if canRelaunch(f)}<ActionButton a="relaunch" i={Rocket} class="primary">Relaunch</ActionButton>{/if}
    {#if s.shared}<ActionButton a="room" class="soft">Crew</ActionButton>{:else}<ActionButton
        a="recover"
        class={f.capsule ? 'primary' : 'soft'}
        i={ShieldCheck}
      >
        {f.capsule ? 'Recover flight' : 'End flight'}
      </ActionButton>{/if}
  </div>
  <div class="flightZoom">
    <Zoom {s} />
  </div>
{/if}
{#if s.pause}<ActionButton a="pause" class="primary resume">Resume</ActionButton>{/if}
