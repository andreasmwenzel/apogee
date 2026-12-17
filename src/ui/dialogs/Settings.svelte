<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { flightModes } from '../../flight/coach.ts'
  import { Volume2, VolumeX, CircleHelp, Gauge } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let { s }: { s: AppState } = $props()
</script>

{#if s.system}
  <p>
    <strong>{s.system.name}</strong> · {s.career ? 'Career' : 'Sandbox'}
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
<ActionButton a="room" class="soft wide">Multiplayer</ActionButton>
{#if location.pathname === '/index.html'}<p>
    <a href="/systems" style="color:inherit">Solar systems & pilot menu</a>
  </p>{/if}
{#if !s.career}
  <h3>Flight control</h3>
  <div class="choices">
    {#each Object.entries(flightModes) as [key, label]}
      <ActionButton a={key} class={s.pilot === key ? 'on' : ''}>{label}</ActionButton>
    {/each}
  </div>
{/if}
<ActionButton a="close" class="primary wide">Done</ActionButton>
