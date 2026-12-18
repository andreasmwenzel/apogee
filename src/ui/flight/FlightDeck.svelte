<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import type { draftPerformance } from '../../flight/propulsion.ts'
  import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Undo2, Redo2 } from 'lucide'
  import StageControls from '../staging/StageControls.svelte'
  import StageList from './StageList.svelte'
  import { relative } from '../../flight/rotation.ts'
  import { terrainAt } from '../../world/surface.ts'
  import { type Measurement, rad, stats } from '../../flight/sim.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { periapsis, num, dist } from '../components/model.ts'
  let {
    s,
    moveStage,
    draft,
    m,
  }: { s: AppState; moveStage: MoveStage; m?: Measurement; draft?: ReturnType<typeof draftPerformance> } =
    $props()
  const f = $derived(s.f)
  const surface = $derived(!f || !m || m.alt < f.b.H || f.gear)
</script>

<div class="panel instruments">
  <div class="status">
    <i></i>
    {#if f}<span id="phase">{f.b.name} / {f.phase}</span>
    {:else}<ActionButton id="phase" a="map" label={s.shared ? 'System map' : 'Choose launch site'}>
        {s.bodies[s.site].name} / On pad <Icon i={ChevronDown} size={13} />
      </ActionButton>{/if}
  </div>
  <div class="readings">
    <div>
      <small>{f?.gear ? 'Radar alt' : 'Altitude'}</small>
      <strong id="alt">{dist(f && m ? m.alt - (f.gear ? terrainAt(f.b, m, f.t) : 0) : 0)}</strong>
    </div>
    <div>
      <small>{surface ? 'Surface' : 'Orbital'} speed</small>
      <strong id="speed">{num(f && m ? (surface ? relative(f).v : m.v) : 0)} m/s</strong>
    </div>
  </div>
  <ActionButton class="quickOrbit" a="telemetry" label="Flight telemetry · V" aria-expanded={!!s.debug}>
    {#if m}<span>
        Ap <b>{dist(m.ap)}</b>
      </span>
      <span>
        Pe <b>{periapsis(m)}</b>
      </span>
    {:else}
      <span>Engines off</span>
      {#if draft}<span>TWR <b>{num(draft.ratio, 2)}</b></span>{/if}
    {/if}
    <Icon i={s.debug ? ChevronUp : ChevronDown} size={14} />
  </ActionButton>
</div>
<div class={f?.docked ? 'flightDeck recovery' : f?.capsule ? 'flightDeck unpowered' : 'flightDeck'}>
  <div class="panel throttle">
    {#if f}<label for="power">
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
    {:else}
      <div class="idleThrottle">Throttle <b id="percent">0%</b></div>
      <ActionButton a="build" class="soft wide">Assembly</ActionButton>
      {#if draft}<small>Available Δv <b>{num(draft.dv)} m/s</b></small>{/if}
    {/if}
  </div>
  <div class={'attitude ' + (s.controls ? 'open' : '')}>
    <div class="angles">
      <span>
        Pitch <b id="pitch">{num((f?.pitch ?? 0) / rad)}°</b>
      </span>
      <span>
        HDG <b>{String(Math.round(450 - (f?.yaw ?? 0) / rad) % 360).padStart(3, '0')}°</b>
      </span>
    </div>
    <canvas id="ball" width="416" height="416" aria-label="Navigation ball showing attitude and velocity"
    ></canvas>
    {#if f}{#each [-1, 1] as d}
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
      {/each}{/if}
  </div>
  <StageControls {s} {moveStage} {draft}>
    <StageList throttle={f?.throttle} stack={f?.stages ?? draft?.stack ?? []} />
  </StageControls>
</div>
