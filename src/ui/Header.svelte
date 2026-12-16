<script lang="ts">
  import { Users, Satellite, ClipboardList, Rocket, Orbit, Boxes, Settings } from 'lucide'
  import ActionButton from './components/ActionButton.svelte'
  import type { AppState } from '../app/profile.ts'
  let {
    view,
    flying,
    countdown,
    status,
    label,
  }: { view: AppState['view']; flying: boolean; countdown: boolean; status: string; label: string } = $props()
  const tabs = $derived([
    ['pad', Rocket, flying ? 'Flight' : 'Launchpad'],
    ['build', Boxes, 'Assembly'],
    ['map', Orbit, 'System Map'],
  ] as const)
</script>

<nav aria-label="Simulation">
  {#each tabs as [id, i, title] (id)}
    <ActionButton
      a={id}
      {i}
      label={title}
      size={17}
      class={view === id ? 'selected' : ''}
      disabled={countdown || (id === 'build' && flying)}
    >
      <span>{title}</span>
    </ActionButton>
  {/each}
</nav>
<aside>
  {#if !countdown}
    <ActionButton
      a="tracking"
      i={Satellite}
      label="Fleet · F · Switch ships with [ and ]"
      class="trackingLink"
    >
      <span>Fleet</span>
    </ActionButton>
    {#if view === 'pad' && !flying}<ActionButton
        a="room"
        label="Multiplayer"
        class="roomLink"
        data-status={status}
        i={Users}
        size={17}
      >
        <span>{label}</span>
      </ActionButton>{/if}
  {/if}
  <ActionButton a="program" i={ClipboardList} label="Mission control" size={20} />
  <ActionButton a="settings" i={Settings} label="Settings" size={20} />
</aside>
