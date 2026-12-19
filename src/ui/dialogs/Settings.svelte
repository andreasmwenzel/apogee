<script lang="ts">
  import { canDevelop, type AppState } from '../../app/profile.ts'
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
  {#if canDevelop(s)}<ActionButton
      a="debug"
      label="Toggle developer tools"
      i={Gauge}
      size={16}
      class={s.debug ? 'on' : ''}
    >
      Developer tools · F3
    </ActionButton>{/if}
</div>
<ActionButton a="room" class="soft wide">
  {s.system?.hosting ? 'Friends' : location.pathname === '/visit' ? 'Crew' : 'Multiplayer'}
</ActionButton>
{#if location.pathname === '/index.html'}<p>
    <a href="/systems" style="color:inherit">Solar systems & pilot menu</a>
  </p>{/if}
<ActionButton a="close" class="primary wide">Done</ActionButton>
