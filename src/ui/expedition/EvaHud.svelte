<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { required } from '../../required.ts'
  import { ArrowUp, ArrowDown, LogOut } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { num, dist } from '../components/model.ts'
  import { closestSite } from '../../world/terra.ts'
  import { padVehicle } from '../../world/spaceport.ts'
  import { fieldTarget } from '../../world/survey.ts'
  import { nearbyActions, packFuel, packCapacity, packAcceleration } from '../../flight/eva.ts'
  import Survey from './Survey.svelte'
  import FieldMap from './FieldMap.svelte'
  import WalkPad from './WalkPad.svelte'
  import CrewPicker from './CrewPicker.svelte'
  import EvaMenu from './EvaMenu.svelte'
  let { s }: { s: AppState } = $props()
  const f = $derived(required(s.f))
  const w = $derived(required(f.walk))
  const jump = $derived(w.jump)
  const fuel = $derived(Math.ceil((1000 * packFuel(w)) / packCapacity) / 10)
  const canLift = $derived(packAcceleration(w) > f.b.gravity)
  const target = $derived(fieldTarget(f))
  const terra = $derived(f.b.id === 2)
  const range = $derived(Math.hypot(w.x, w.z))
  const actions = $derived(nearbyActions(f))
</script>

<div class="evaKit">
  <CrewPicker id={s.explorer} />
  <div class="evaInfo">
    <span>
      <b>{f.b.name}</b> · {f.fieldTrip ? (padVehicle(f) ? 'Rocket' : 'Pad') : terra ? 'Pod' : 'Ship'}{' '}
      {dist(range)}
      <small>
        {terra
          ? (f.findings?.length ?? 0) + ' / 5 sites'
          : f.samples.includes(f.b.id)
            ? 'Sample secured'
            : f.b.terrain}
      </small>
    </span>
    {#if f.fieldTrip}<ActionButton a="endSurvey" i={LogOut} label="Return to spaceport" />{/if}
  </div>
</div>
{#if terra}<FieldMap {f} site={closestSite(f)} />{/if}
{#if target}<Survey {f} {target} />{/if}
{#if !terra && !target && range > 5}<Survey
    {f}
    target={{ x: 0, z: 0, collected: true, distance: range, near: false }}
  />{/if}
<WalkPad />
<div class="evaKeys">
  <kbd>WASD</kbd> Move <kbd>Space</kbd> Jump <kbd>R</kbd> Pack
</div>
<div class="evaPack">
  {#if jump}<div class="evaAltitude">
      {num(jump.height, 1)} m · {jump.velocity >= 0 ? '↑' : '↓'}
      {num(Math.abs(jump.velocity), 1)} m/s
    </div>{/if}
  {#if w.rcs}<small class={!jump && !canLift ? 'gravityHint' : 'jetHint'}>
      {#if !jump && !canLift}{'Jump first · high gravity'}{:else}
        <kbd>Shift</kbd> Up <kbd>C</kbd> Down
      {/if}
    </small>{/if}
  {#if !fuel}<small>{f.fieldTrip ? 'Refill at camp' : 'Board to refill'}</small>{/if}
  <ActionButton
    a="rcs"
    class="packMeter"
    aria-pressed={!!w.rcs}
    aria-keyshortcuts="R"
    disabled={s.pause || !fuel}
    title="Toggle RCS pack (R)"
  >
    <span>RCS {w.rcs ? 'ON' : 'OFF'}</span>
    <b>{fuel}%</b>
    <i style:width={fuel + '%'}></i>
  </ActionButton>
  <div class="evaThrusters">
    {#if w.rcs}
      <ActionButton a="jetDown" i={ArrowDown} label="Thrust down" disabled={!jump || s.pause} />
      <ActionButton a="jetUp" i={ArrowUp} label="Thrust up" disabled={s.pause} />
    {/if}
    <ActionButton a="jump" class="jumpButton" aria-keyshortcuts="Space" disabled={!!jump || s.pause}>
      Jump
    </ActionButton>
  </div>
</div>
{#if s.evaMenu?.walk === w && !s.pause}<EvaMenu
    menu={s.evaMenu}
    {f}
    {actions}
  />{:else}{#if !!actions.length && !s.pause}<div class="evaPrompt">
      {#each actions as { action, label } (action)}
        <ActionButton a={action}>
          <kbd>{action === 'eva' || action === 'endSurvey' ? 'B' : 'E'}</kbd>
          {label}
        </ActionButton>
      {/each}
    </div>{/if}{/if}
