<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { flightModes } from '../../flight/coach.ts'
  import { Volume2, VolumeX, CircleHelp, Gauge } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { num, dist } from '../components/model.ts'
  let { s }: { s: AppState } = $props()
  const locked = $derived(!!s.f || !!s.count)
</script>

{#if s.system}
  <p>
    <strong>{s.system.name}</strong> · {s.career ? 'Career' : 'Sandbox'} ·
    <a href="/systems" style="color:inherit">Switch solar system</a>
  </p>
{/if}
<div class="choices preferences">
  <ActionButton a="help" label="Flight guide" i={CircleHelp} size={16}>Guide</ActionButton>
  <ActionButton a="sound" label="Toggle sound" i={s.sound ? Volume2 : VolumeX} size={16}>
    {s.sound ? 'Sound on' : 'Sound off'}
  </ActionButton>
  <ActionButton a="debug" label="Toggle debug panel" i={Gauge} size={16} class={s.debug ? 'on' : ''}>
    Debug · F3
  </ActionButton>
</div>
<h3>Planet scale</h3>
<p>
  Terra · {dist(s.bodies[2].R)} radius · {num(s.bodies[2].gravity / 9.80665, 2)} g. {s.career
    ? 'Career is balanced for Standard. Large and Full size can put research goals beyond early hardware.'
    : 'Full size uses Earth dimensions and needs a high delta-v design.'}
</p>
<div class="choices">
  {#each [0.65, 1, 1.25] as scale, i}
    <ActionButton
      a={'scale-' + scale}
      label={'Scale ' + scale}
      class={s.scale === scale ? 'on' : ''}
      disabled={locked}
    >
      {['Small', 'Standard', 'Large'][i]}<small>{scale}×</small>
    </ActionButton>
  {/each}
</div>
<ActionButton
  a="scale-full"
  label="Full size"
  class={'soft wide ' + (s.scale === 'full' ? 'on' : '')}
  disabled={locked}
>
  Full size · 6,371 km
</ActionButton>
{#if locked}<p>Return to the launchpad to change scale.</p>{/if}
<ActionButton a="room" class="soft wide">Multiplayer</ActionButton>
{#if location.pathname === '/play' || location.pathname === '/index.html'}<p>
    <a href="/account" style="color:inherit">Pilot account and sign out</a>
  </p>{/if}
<h3>Planet rotation</h3>
<p>
  Rotating surfaces carry the launch vehicle and the local atmosphere. The speed display switches to orbital
  velocity above the atmosphere.
</p>
<div class="choices">
  <ActionButton a="rotateOn" class={s.rotation ? 'on' : ''} disabled={locked}>Rotating</ActionButton>
  <ActionButton a="rotateOff" class={s.rotation ? '' : 'on'} disabled={locked}>Static</ActionButton>
</div>
<h3>Flight control</h3>
<div class="choices">
  {#each Object.entries(flightModes) as [key, label]}
    <ActionButton a={key} class={s.pilot === key ? 'on' : ''} disabled={!!s.count}>{label}</ActionButton>
  {/each}
</div>
<ActionButton a="close" class="primary wide">Done</ActionButton>
