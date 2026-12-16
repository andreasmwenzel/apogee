<script lang="ts">
  import { useQuery, useConvexClient } from 'convex-svelte'
  import { current, list, rename } from '../../../../src/hosted/api.ts'
  import Profile from '../../lib/Profile.svelte'
  import Orbit from '../../lib/Orbit.svelte'

  const pilot = useQuery(current, {})
  const catalog = useQuery(list, {})
  const selected = $derived(catalog.data?.systems?.find((system) => system.selected))
  const client = useConvexClient()
</script>

<svelte:head><title>Pilot account · Apogee</title></svelte:head>

{#if pilot.data}
  <div class="title">
    <h1>Pilot account</h1>
    <small>{pilot.data.role}</small>
  </div>
  <div class="workspace">
    <Profile
      displayName={pilot.data.displayName}
      save={async (displayName) => !!(await client.mutation(rename, { displayName }))}
    />
    <section class="detail">
      <Orbit />
      <div class="content">
        {#if selected}
          <small>{selected.mode}</small>
          <h2>{selected.name}</h2>
          <a class="primary" href={'/play?system=' + selected.id} data-sveltekit-reload>Play Apogee</a>
        {:else if catalog.isLoading}
          <p>Preparing flight deck…</p>
        {:else}
          <h2>Flight deck</h2>
          <a class="primary" href="/systems">Choose a solar system</a>
        {/if}
        <footer><a href="/index.html" data-sveltekit-reload>Open local saves</a></footer>
      </div>
    </section>
  </div>
{/if}
