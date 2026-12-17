<script lang="ts">
  import { useConvexClient, useQuery } from 'convex-svelte'
  import type { Snippet } from 'svelte'
  import Horizon from './Horizon.svelte'
  import Welcome from './Welcome.svelte'
  import { report } from '../../../src/hosted/browser-reports.ts'
  import PilotPreferences from '../../../src/ui/kit/PilotPreferences.svelte'
  import { current, rename, setTheme, type PilotChange } from '../../../src/hosted/api.ts'
  import { ChevronDown, Settings2, LogOut, X } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'

  let { view, children }: { view: string; children: Snippet } = $props()
  let ready = $state(false)
  const pilot = useQuery(current, {})
  const client = useConvexClient()
  let preferences = $state(false)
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
  <div class="hosted" style:--sky="url('/orbit.png')" data-theme={pilot.data.theme}>
    <header>
      <a class="logo" href="/systems" data-sveltekit-reload>
        <img src="/mark.svg" width="38" height="34" alt="" />APOGEE
      </a>
      <button class="pilot" popovertarget="pilot-menu" aria-label={'Pilot menu · ' + pilot.data.displayName}>
        <b>{pilot.data.displayName.slice(0, 1)}</b><span>{pilot.data.displayName}</span><Icon
          i={ChevronDown}
          size={15}
        />
      </button>
      <nav
        id="pilot-menu"
        popover="auto"
        aria-label="Pilot"
        class:preferences
        ontoggle={(event) => {
          if (event.newState === 'closed') preferences = false
        }}
      >
        {#if preferences}
          <div class="heading">
            <strong>Account & preferences</strong>
            <button aria-label="Close preferences" popovertarget="pilot-menu" popovertargetaction="hide">
              <Icon i={X} />
            </button>
          </div>
          <PilotPreferences
            displayName={pilot.data.displayName}
            theme={pilot.data.theme}
            {save}
          />
        {:else}
          <button onclick={() => (preferences = true)}><Icon i={Settings2} />Account & preferences</button>
          <form action="/logout" method="post"><button><Icon i={LogOut} />Sign out</button></form>
        {/if}
      </nav>
    </header>
    <main>{@render children()}</main>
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
  .pilot,
  nav {
    background: #0b1729f7;
    border: 1px solid var(--line);
    color: white;
  }
  .pilot {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0.6rem;
  }
  .pilot span {
    max-width: 28vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  b {
    display: grid;
    place-items: center;
    border-radius: 50%;
    width: 1.65rem;
    height: 1.65rem;
    color: #07182b;
    background: var(--accent);
    text-transform: uppercase;
  }
  nav {
    position: fixed;
    inset: 4.5rem var(--header-inset) auto auto;
    margin: 0;
    padding: 0.35rem;
    border-radius: 0.6rem;
    box-shadow: 0 10px 30px #0005;
  }
  nav.preferences {
    width: min(340px, 90vw);
    padding: 0.75rem 1rem 1rem;
    max-height: calc(100dvh - 5rem);
  }
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.6rem;
  }
  nav .heading button {
    width: 44px;
    justify-content: center;
  }
  nav button {
    display: flex;
    gap: 0.65rem;
    align-items: center;
    color: inherit;
    font-weight: 500;
    padding: 0.65rem;
    min-height: 44px;
    border-radius: 0.4rem;
    width: 100%;
  }
  nav button:hover {
    background: var(--ap-selected);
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
