<script lang="ts">
  import '@fontsource-variable/inter-tight'
  import '@fontsource-variable/orbitron'
  import '@fontsource/space-mono/400.css'
  import '../../../../src/systems/style.css'
  import { setupConvex, setupAuth, useAuth } from 'convex-svelte'
  import { untrack } from 'svelte'
  import type { LayoutProps } from './$types'

  let { data, children }: LayoutProps = $props()
  let role = $state<'' | 'owner' | 'visitor'>('')
  setupConvex(
    untrack(() => data.url),
    { initialAuthTokenReuse: true },
  )
  setupAuth(() => ({
    isLoading: false,
    isAuthenticated: !!role,
    fetchAccessToken: async () => {
      const response = await fetch('/' + role, { method: 'POST' })
      return response.ok ? response.text() : null
    },
  }))
  const auth = useAuth()
</script>

<svelte:head><title>Solar systems · Apogee</title></svelte:head>
<header>
  <a class="logo" href="/">APOGEE</a>
  <nav>
    <small>Local demo</small>
    {#if role}<button class="quiet" onclick={() => (role = '')}>Sign out</button>{/if}
  </nav>
</header>
<main>
  {#if !role}
    <div class="title"><h1>Choose a test account</h1></div>
    <div class="actions">
      <button class="primary" onclick={() => (role = 'owner')}>Pilot</button>
      <button class="quiet" onclick={() => (role = 'visitor')}>Visitor</button>
    </div>
    <footer>
      Open two windows as Pilot to see changes sync. Visitor has no access to these solar systems.
    </footer>
  {:else if auth.isLoading}
    <p>Signing in…</p>
  {:else if auth.isAuthenticated}
    {@render children()}
  {:else}
    <p role="alert">Sign-in failed. Sign out to try again.</p>
  {/if}
</main>
