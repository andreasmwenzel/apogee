<script lang="ts">
  import { LogOut, Orbit, Settings2, Users } from 'lucide'
  import type { AppState } from '../app/profile.ts'
  import Icon from './components/Icon.svelte'
  let { system }: { system: NonNullable<AppState['system']> } = $props()
  let panel: HTMLElement
  function handleKey(event: KeyboardEvent) {
    // Let Escape dismiss the popover without changing views or pausing flight.
    if (panel.matches(':popover-open')) event.stopPropagation()
  }
</script>

<svelte:window onkeydowncapture={handleKey} />

<button class="pilot" aria-label={'Pilot menu · ' + system.pilot} popovertarget="pilot-menu">
  <b>{system.pilot.slice(0, 1)}</b>
</button>
<div id="pilot-menu" popover="auto" bind:this={panel}>
  <strong>{system.pilot}</strong>
  <small>{system.name}</small>
  <button data-do="room" onclick={() => panel.hidePopover()}><Icon i={Users} />Multiplayer</button>
  <button data-do="pilotAccount" onclick={() => panel.hidePopover()}>
    <Icon i={Settings2} />Account & preferences
  </button>
  <div class="exits">
    <button data-do="leaveSystem" onclick={() => panel.hidePopover()}>
      <Icon i={Orbit} />Leave system
    </button>
    <form action="/logout" method="post">
      <button><Icon i={LogOut} />Sign out</button>
    </form>
  </div>
</div>

<style>
  .pilot {
    position: relative;
    min-width: 34px;
  }
  /* Expand toward the empty edge of the screen, away from Settings. */
  .pilot::after {
    content: '';
    position: absolute;
    left: 0;
    top: 50%;
    translate: 0 -50%;
    width: 44px;
    height: 44px;
  }
  .pilot b {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    font-size: 13px;
    text-transform: uppercase;
    color: #081426;
    background: var(--ap-accent);
  }
  #pilot-menu {
    position: fixed;
    inset: 60px var(--gutter) auto auto;
    pointer-events: auto;
    margin: 0;
    width: min(278px, 94vw);
    max-height: calc(100dvh - 70px);
    padding: 6px;
    background: linear-gradient(135deg, #14253a, #081321);
    border: var(--line);
    border-radius: 9px;
    color: white;
    box-shadow: 0 10px 30px #0006;
  }
  #pilot-menu :is(strong, small) {
    display: block;
    margin: 6px 10px;
    overflow-wrap: anywhere;
  }
  #pilot-menu small {
    color: #b4c9de;
    margin-bottom: 12px;
  }
  #pilot-menu button {
    justify-content: start;
    gap: 9px;
    font-size: 15px;
    color: #edf5ff;
    width: 100%;
    min-height: 44px;
    padding: 0 10px;
  }
  .exits {
    display: grid;
    grid-template-columns: 1.25fr 1fr;
    border-top: var(--line);
    padding-top: 5px;
    margin-top: 5px;
  }
  .exits form {
    border-left: var(--line);
  }
  #pilot-menu .exits form button {
    color: #ffc390;
  }
  #pilot-menu .exits button {
    color: var(--ap-accent);
    justify-content: center;
    white-space: normal;
    height: auto;
    gap: 7px;
  }
</style>
