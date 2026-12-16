<script lang="ts">
  import { useQuery, useConvexClient } from 'convex-svelte'
  import { current, rename } from '../../../../src/hosted/api.ts'
  import Profile from '../../lib/Profile.svelte'
  import Orbit from '../../lib/Orbit.svelte'

  const pilot = useQuery(current, {})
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
        <h2>Flight deck</h2>
        <p>Build and fly using your local fleet and designs on this device.</p>
        <a class="primary" href="/play" data-sveltekit-reload>Play Apogee</a>
      </div>
    </section>
  </div>
{/if}
