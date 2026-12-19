<script lang="ts">
  import { useConvexClient, useQuery } from 'convex-svelte'
  import { ArrowRight, Plus, Shield } from 'lucide'
  import Icon from '../../../../src/ui/components/Icon.svelte'
  import SystemMap from '../../lib/SystemMap.svelte'
  import { onMount } from 'svelte'
  import { list, select, type SolarSystem, type SystemColor } from '../../../../src/hosted/api.ts'
  import { isAdmin } from '../../../../src/hosted/access.ts'
  import { report } from '../../../../src/hosted/browser-reports.ts'
  import CreateSystem from '../../lib/CreateSystem.svelte'
  import SystemRow from '../../lib/SystemRow.svelte'

  const systemThemes: Record<SystemColor, SolarSystem['theme']> = {
    red: 'coral',
    green: 'mint',
    blue: 'cobalt',
  }
  const client = useConvexClient()
  const catalog = useQuery(list, {})
  const admin = $derived(isAdmin(catalog.data))
  const selected = $derived(catalog.data?.systems.find((system) => system.selected))
  const selectionTheme = $derived(selected?.primaryColor ? systemThemes[selected.primaryColor] : undefined)
  let creating = $state(false)
  const timestamp = $derived(selected && new Date(selected.systemTime * 1000).toISOString())
  let connected = $state(client.connectionState().isWebSocketConnected)
  const live = $derived(connected && !!catalog.data)
  onMount(() => client.subscribeToConnectionState((state) => (connected = state.isWebSocketConnected)))

  $effect(() => {
    if (catalog.error) report('convex', 'systems:list', catalog.error)
  })

  let error = $state('')
  async function choose(id: string) {
    error = ''
    try {
      if (!(await client.mutation(select, { id }))) error = 'That solar system is unavailable.'
    } catch (failure) {
      report('convex', 'systems:select', failure)
      error = 'Could not confirm the selection. Check your list before retrying.'
    }
  }
</script>

<svelte:head><title>{creating ? 'New solar system' : 'Solar systems'} · Apogee</title></svelte:head>
{#if catalog.error}
  <p role="alert">Could not load your solar systems.</p>
{:else if catalog.data === null}
  <p>This account has no access.</p>
{:else if !catalog.data}
  <p role="status">Loading…</p>
{:else if creating}
  <CreateSystem
    hosting={catalog.data.hosting}
    isAdmin={admin}
    systems={catalog.data.systems}
    {connected}
    back={() => (creating = false)}
  />
{:else}
  <div class="workspace picker">
    <section class="catalog" aria-label="Your solar systems">
      <div class="title">
        <h1>Solar systems</h1>
        <span role="status" class:live>{live ? 'Live' : 'Reconnecting…'}</span>
      </div>
      <div class="systems">
        {#each catalog.data.systems as system (system.id)}
          <SystemRow {system} {connected} {choose} {selectionTheme} />
        {:else}
          <p>Create your first solar system to get started.</p>
        {/each}
      </div>
      <div class="actions">
        <button
          class="new"
          onclick={() => {
            creating = true
            error = ''
          }}
        >
          <Icon i={Plus} />New solar system
        </button>
        {#if admin}
          <a href="/admin"><Icon i={Shield} />Admin</a>
        {/if}
      </div>
      {#if error}<p role="alert">{error}</p>{/if}
    </section>
    <section class="selection" aria-label="Selected system">
      <SystemMap time={selected?.systemTime} />
      {#if selected && timestamp}
        <div class="details" data-theme={selectionTheme}>
          <small>
            {selected.mode} / {selected.shared ? 'Shared' : 'Personal'}{selected.developerMode
              ? ' · Developer'
              : ''}
          </small>
          <h2 title={selected.name}>{selected.name}</h2>
          {#if selected.developerMode && !admin}
            <p>Admin access required to open this system.</p>
          {:else if connected}
            <a class="primary" href={'/play?system=' + selected.id} data-sveltekit-reload>
              <span>Play {selected.name}</span><Icon i={ArrowRight} />
            </a>
          {/if}
          <footer>
            System time · <time datetime={timestamp}>{timestamp.slice(0, 19).replace('T', ' ')} UTC</time>
          </footer>
        </div>
      {/if}
    </section>
  </div>
{/if}

<style>
  .picker {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    grid-template-rows: minmax(0, 1fr);
  }
  .catalog,
  .selection {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .catalog {
    justify-content: center;
  }
  .systems {
    display: grid;
    gap: 0.55rem;
    max-height: min(50dvh, 32rem);
    overflow: auto;
    scrollbar-width: thin;
    padding: 4px;
    margin: -4px;
  }
  .actions {
    display: flex;
    gap: 0.6rem;
    margin-top: 0.85rem;
  }
  .actions a {
    color: var(--muted);
    text-decoration: none;
    border-radius: 0.55rem;
    padding: 0 0.85rem;
  }
  .actions a:hover {
    color: var(--accent);
    border-color: currentColor;
  }
  .new {
    flex: 1;
    padding-inline: 0.4rem;
  }
  .new,
  .actions a {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.55rem;
    min-height: 44px;
    background: #0b1b30cc;
    border: 1px solid var(--line);
  }
  .details {
    display: flex;
    flex-direction: column;
    --accent: var(--ap-accent);
    text-shadow: 0 2px 8px #000;
  }
  h2 {
    font-size: clamp(2rem, 4vw, 3.1rem);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  footer {
    font-size: 0.85rem;
    color: #d0dbe9;
    margin-top: 0.65rem;
  }
  .selection a {
    text-shadow: none;
  }
  .selection a span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 1100px) and (orientation: portrait) {
    .picker {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      gap: 1rem;
    }
    .systems {
      max-height: clamp(5rem, 100dvh - 28rem, 25dvh);
    }
  }
  @media (max-width: 900px), (max-height: 600px) {
    .title {
      margin-bottom: 0.8rem;
      gap: 0.4rem;
    }
    h1,
    h2 {
      font-size: clamp(1.5rem, 4dvh, 2rem);
    }
    h2 {
      margin-bottom: 0;
    }
    .selection a,
    .actions {
      margin-top: 0.65rem;
    }
  }
</style>
