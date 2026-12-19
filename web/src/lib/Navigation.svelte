<script lang="ts">
  import { useConvexClient, useQuery } from 'convex-svelte'
  import type { Snippet } from 'svelte'
  import Horizon from './Horizon.svelte'
  import Welcome from './Welcome.svelte'
  import { report } from '../../../src/hosted/browser-reports.ts'
  import { Users } from 'lucide'
  import { friendNotices } from '../../../src/ui/kit/friend-notices.ts'
  import Chat from '../../../src/ui/kit/Chat.svelte'
  import Friends from '../../../src/ui/kit/Friends.svelte'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import { chat, findFriend, friendList, manageFriend, requestVisit } from '../../../src/hosted/api.ts'
  import PilotPreferences from '../../../src/ui/kit/PilotPreferences.svelte'
  import { current, rename, setTheme, type PilotChange } from '../../../src/hosted/api.ts'
  import TopBar from '../../../src/ui/kit/TopBar.svelte'
  import PilotMenu from '../../../src/ui/kit/PilotMenu.svelte'

  let { view, children }: { view: string; children: Snippet } = $props()
  let ready = $state(false)
  const pilot = useQuery(current, {})
  const roster = useQuery(friendList, {})
  const client = useConvexClient()
  let now = $state(Date.now())
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 5000)
    return () => clearInterval(timer)
  })
  $effect(() => {
    if (pilot.error) report('convex', 'players:current', pilot.error)
  })
  async function save(change: PilotChange) {
    try {
      return 'displayName' in change
        ? !!(await client.mutation(rename, change))
        : await client.mutation(setTheme, change)
    } catch (failure) {
      report('convex', 'displayName' in change ? 'players:rename' : 'players:setTheme', failure)
      return false
    }
  }
</script>

{#if pilot.data && !ready}
  <Welcome {view} name={pilot.data.displayName} done={() => (ready = true)} />
{:else if pilot.data}
  {@const { displayName, theme } = pilot.data}
  <div class="hosted" style:--sky="url('/orbit.png')" data-theme={theme}>
    <header>
      <a class="logo" href="/systems" data-sveltekit-reload>
        <img src="/mark.svg" width="38" height="34" alt="" />APOGEE
      </a>
      <TopBar>
        <div class="segment">
          {#if roster.data?.people}
            <button
              type="button"
              aria-label="Friends"
              title="Friends"
              popovertarget="friends-menu"
              class:pending={friendNotices(roster.data, now).length > 0}
            >
              <Icon i={Users} />
            </button>
          {/if}
          <PilotMenu pilot={displayName} friendCode={roster.data?.code} named>
            {#snippet preferences()}
              <PilotPreferences {displayName} {theme} {save} />
            {/snippet}
          </PilotMenu>
        </div>
      </TopBar>
      {#if roster.data?.people}
        <div id="friends-menu" popover="auto">
          <Friends
            data={roster.data}
            ask={async (system) => !!(await client.mutation(requestVisit, { system }))}
            lookup={(code) => client.query(findFriend, { code })}
            manage={(action) => client.mutation(manageFriend, { action })}
          />
        </div>
      {/if}
    </header>
    <main>{@render children()}</main>
    {#if roster.data?.people}<Chat {chat} {client} />{/if}
  </div>
{:else if pilot.isLoading}
  <Horizon><p role="status">Loading pilot…</p></Horizon>
{:else}
  <main>
    <h1>{pilot.error ? 'Cannot reach flight control' : 'Session ended'}</h1>
    <a href="/" data-sveltekit-reload>Sign in</a>
  </main>
{/if}

<style>
  #friends-menu {
    position: fixed;
    inset: var(--pilot-menu-top) var(--pilot-menu-right) auto auto;
    margin: 0;
    width: min(390px, calc(100vw - 2rem));
    box-sizing: border-box;
    padding: 16px;
    max-height: calc(100dvh - var(--pilot-menu-top) - 12px);
    overflow: auto;
    background: linear-gradient(155deg, #192d46, #0a1625);
    border: 1px solid #506984;
    border-radius: 12px;
    box-shadow: 0 18px 52px #0008;
  }
  .pending {
    box-shadow: inset 0 -3px var(--ap-accent);
  }
  .hosted {
    position: relative;
    isolation: isolate;
    --accent: var(--ap-accent);
    --header-inset: 1rem;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    background:
      linear-gradient(90deg, #060f20f7, #060f20da 28%, #060e1d30 72%),
      linear-gradient(transparent 47%, #020c1a88 70%, #040c1aec),
      var(--sky) 65% center/cover fixed;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: clamp(0.5rem, 2.5dvh, 1.5rem) var(--header-inset);
    --pilot-menu-top: calc(clamp(0.5rem, 2.5dvh, 1.5rem) + 46px);
    --pilot-menu-right: var(--header-inset);
  }
  main {
    width: auto;
    margin: auto max(5vw, (100vw - 1140px)/2);
    padding: 1.5rem 0 4rem;
  }
  .hosted:has(:global(.picker)) {
    height: 100dvh;
  }
  main:has(:global(.picker)) {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    margin: 0 clamp(1rem, 4vw, 5rem);
    padding-block: clamp(0.5rem, 5dvh - 1.5rem, 2rem) clamp(1rem, 8dvh - 2rem, 4rem);
  }
  @media (max-width: 700px) {
    main {
      padding: 0 0 1.5rem;
      margin-top: 1rem;
    }
    .hosted {
      background-image: linear-gradient(#0612268c, #06122699 55%, #040919ee), var(--sky);
    }
  }
</style>
