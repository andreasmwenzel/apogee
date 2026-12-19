<script lang="ts">
  import FriendAlerts from './kit/FriendAlerts.svelte'
  import type { Visits } from '../hosted/visits.ts'
  import { Users, Satellite, ClipboardList, Rocket, Orbit, Boxes, Settings } from 'lucide'
  import ActionButton from './components/ActionButton.svelte'
  import TopBar from './kit/TopBar.svelte'
  import PilotMenu from './kit/PilotMenu.svelte'
  import { topBar } from './topbar.ts'
  import type { AppState } from '../app/profile.ts'
  let {
    view,
    flying,
    shared = false,
    pending = false,
    visits,
    paused,
    openFriends,
    status,
    label,
    system,
    tracked,
  }: {
    shared?: boolean
    pending?: boolean
    visits?: Visits
    paused?: boolean
    openFriends?: (id?: string) => void
    system: AppState['system']
    view: AppState['view']
    flying: boolean
    status: string
    label: string
    tracked: number
  } = $props()
  const bar = $derived(topBar({ view, flying, shared, signedIn: !!system, tracked }))
  const views = $derived({
    pad: [Rocket, flying ? 'Flight' : 'Launchpad'],
    build: [Boxes, 'Assembly'],
    map: [Orbit, 'System Map'],
  } as const)
</script>

<div class="dock">
  <TopBar>
    <nav class="segment" aria-label="Views">
      {#each bar.views as id (id)}
        <ActionButton a={id} i={views[id][0]} label={views[id][1]} size={17} class="view" />
      {/each}
    </nav>
    {#if bar.tools.length}
      <div class="segment">
        {#if bar.tools.includes('tracking')}
          <ActionButton a="tracking" i={Satellite} label="Fleet · F · Switch ships with [ and ]" size={17} />
        {/if}
        {#if bar.tools.includes('program')}
          <ActionButton a="program" i={ClipboardList} label="Mission control" size={17} />
        {/if}
      </div>
    {/if}
    <div class="segment">
      <ActionButton
        a="room"
        i={Users}
        label={system?.hosting
          ? pending
            ? 'Friends · New requests'
            : 'Friends'
          : location.pathname === '/visit'
            ? 'Crew'
            : 'Multiplayer · ' + label}
        data-pending={pending || undefined}
        class={flying && !shared && !system ? 'room solo' : 'room'}
        data-status={status}
        size={17}
      />
      {#if bar.menu === 'pilot' && system}
        <PilotMenu
          friendCode={visits?.friends?.code}
          pilot={system.pilot}
          system={system.name}
          settings
          leave
        />
      {:else}
        <ActionButton a="settings" i={Settings} label="Settings" size={17} />
      {/if}
    </div>
  </TopBar>
  {#if visits && openFriends}<FriendAlerts {visits} open={openFriends} paused={!!paused} />{/if}
</div>

<style>
  /* Every game view docks the bar in the top-right corner. */
  .dock :global([data-pending]) {
    box-shadow: inset 0 -3px var(--ap-accent);
    color: var(--ap-accent);
  }
  .dock {
    position: absolute;
    top: var(--gutter);
    right: var(--gutter);
    z-index: 10;
    --pilot-menu-top: calc(var(--gutter) + 46px);
    --pilot-menu-right: var(--gutter);
  }
  /* Flight aligns the bar with the instruments on the opposite edge. */
  :global(.cockpit) .dock {
    top: var(--edge);
    right: var(--edge);
    --pilot-menu-top: calc(var(--edge) + 46px);
    --pilot-menu-right: var(--edge);
  }
  nav :global(.view) {
    color: var(--ap-accent);
  }
  .segment :global(.room[data-status='online']) {
    color: #78f6c9;
  }
  /* A phone cannot fit the flight clock and five buttons, so solo flight drops the room. */
  @media (max-width: 520px) {
    .segment :global(.room.solo) {
      display: none;
    }
  }
</style>
