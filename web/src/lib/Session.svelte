<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import { setupConvex, setupAuth, useAuth } from 'convex-svelte'
  import Horizon from './Horizon.svelte'
  import Navigation from './Navigation.svelte'

  let { url, view, children }: { url: string; view: string; children: Snippet } = $props()
  let ended = $state(false)
  setupConvex(
    untrack(() => url),
    { initialAuthTokenReuse: true },
  )

  async function token({ forceRefreshToken }: { forceRefreshToken: boolean }) {
    try {
      const response = await fetch('/token', {
        method: 'POST',
        headers: { 'X-Apogee-View': view, 'X-Apogee-Refresh': String(forceRefreshToken) },
      })
      if (response.ok) return await response.text()
    } catch {
      // A disconnected browser must not continue writing as a stale login.
    }
    ended = true
    return null
  }
  setupAuth(() => ({ isLoading: false, isAuthenticated: !ended, fetchAccessToken: token }))
  const auth = useAuth()
</script>

<svelte:window
  onpageshow={(e) => {
    if (e.persisted) location.reload()
  }}
/>
{#if ended || (!auth.isLoading && !auth.isAuthenticated)}
  <main>
    <h1>Session ended</h1>
    <a href="/" data-sveltekit-reload>Sign in</a>
  </main>
{:else if auth.isLoading}
  <Horizon><p role="status">Connecting to flight control…</p></Horizon>
{:else}
  <Navigation {view}>{@render children()}</Navigation>
{/if}
