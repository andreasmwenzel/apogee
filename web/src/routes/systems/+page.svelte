<script lang="ts">
  import { useConvexClient, useQuery } from 'convex-svelte'
  import { onMount } from 'svelte'
  import { list, select } from '../../../../src/hosted/api.ts'
  import { report } from '../../../../src/hosted/browser-reports.ts'
  import CreateSystem from '../../lib/CreateSystem.svelte'
  import SystemRow from '../../lib/SystemRow.svelte'

  const client = useConvexClient()
  const catalog = useQuery(list, {})
  const selected = $derived(catalog.data?.systems.find((system) => system.selected))
  const pilot = $derived(catalog.data?.pilot)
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

<svelte:head><title>Solar systems · Apogee</title></svelte:head>
<div class="title">
  <h1>Solar systems</h1>
  <span role="status" class:live>
    {#if !connected}Reconnecting…{:else if catalog.isLoading}Loading…{:else if catalog.data}Live{/if}
  </span>
</div>
{#if catalog.error}
  <p role="alert">Could not load your solar systems.</p>
{:else if catalog.data === null}
  <p>This account has no access.</p>
{:else if catalog.data}
  <div class="workspace">
    <section aria-label="Your solar systems">
      <small>Pilot</small>
      <h2>{pilot}</h2>
      {#each catalog.data.systems as system (system.id)}
        <SystemRow {system} {connected} {choose} />
      {:else}
        <p>Create your first solar system to get started.</p>
      {/each}
      {#if selected && connected}
        <a class="primary" href={'/play?system=' + selected.id} data-sveltekit-reload>Play {selected.name}</a>
        <footer>Ships and designs stay on this device.</footer>
      {/if}
      {#if error}<p role="alert">{error}</p>{/if}
    </section>
    <CreateSystem {connected} />
  </div>
{/if}
