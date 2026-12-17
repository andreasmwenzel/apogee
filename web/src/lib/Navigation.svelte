<script lang="ts">
  import { useQuery } from 'convex-svelte'
  import type { Snippet } from 'svelte'
  import { current } from '../../../src/hosted/api.ts'
  import { report } from '../../../src/hosted/browser-reports.ts'
  import { ChevronDown, Orbit, Settings2, LogOut } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'

  let { children }: { children: Snippet } = $props()
  const pilot = useQuery(current, {})
  let menu = $state<HTMLElement>()
  $effect(() => {
    if (pilot.error) report('convex', 'players:current', pilot.error)
  })
</script>

{#if pilot.data}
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
      <nav id="pilot-menu" bind:this={menu} popover="auto" aria-label="Pilot">
        <a href="/systems" data-sveltekit-reload onclick={() => menu?.hidePopover()}>
          <Icon i={Orbit} />Solar systems
        </a>
        <a href="/account" onclick={() => menu?.hidePopover()}><Icon i={Settings2} />Account & preferences</a>
        <form action="/logout" method="post"><button><Icon i={LogOut} />Sign out</button></form>
      </nav>
    </header>
    <main>{@render children()}</main>
  </div>
{:else if pilot.isLoading}
  <main><p role="status">Loading pilot…</p></main>
{:else}
  <main>
    <h1>{pilot.error ? 'Cannot reach flight control' : 'Session ended'}</h1>
    <a href="/" data-sveltekit-reload>Sign in</a>
  </main>
{/if}

<style>
  .hosted {
    --accent: var(--ap-accent);
    --margin: max(5vw, (100vw - 1140px)/2);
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
    padding: 1.25rem var(--margin);
  }
  main {
    width: auto;
    margin: auto var(--margin);
    padding: 1.5rem 0 4rem;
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
    inset: 4.5rem var(--margin) auto auto;
    margin: 0;
    padding: 0.35rem;
    border-radius: 0.6rem;
    box-shadow: 0 10px 30px #0005;
  }
  nav a,
  nav button {
    display: flex;
    gap: 0.65rem;
    align-items: center;
    color: inherit;
    text-decoration: none;
    font-weight: 500;
    padding: 0.65rem;
    min-height: 44px;
    border-radius: 0.4rem;
    width: 100%;
  }
  nav a:hover,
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
