<script lang="ts">
  import { useQuery } from 'convex-svelte'
  import { page } from '$app/state'
  import type { Snippet } from 'svelte'
  import { current } from '../../../src/hosted/api.ts'
  import { report } from '../../../src/hosted/browser-reports.ts'

  let { children }: { children: Snippet } = $props()
  const pilot = useQuery(current, {})
  $effect(() => {
    if (pilot.error) report('convex', 'players:current', pilot.error)
  })
</script>

{#if pilot.data}
  <header>
    <a class="logo" href="/account"><img src="/mark.svg" width="38" height="34" alt="" />APOGEE</a>
    <nav aria-label="Pilot">
      <a href="/account" aria-current={page.url.pathname === '/account' ? 'page' : undefined}>Account</a>
      <a href="/systems" aria-current={page.url.pathname === '/systems' ? 'page' : undefined}>
        Solar systems
      </a>
      <form action="/logout" method="post"><button class="quiet">Sign out</button></form>
    </nav>
  </header>
  <main>
    {@render children()}
  </main>
{:else if pilot.isLoading}
  <main><p role="status">Loading pilot…</p></main>
{:else}
  <main>
    <h1>{pilot.error ? 'Cannot reach flight control' : 'Session ended'}</h1>
    <a href="/" data-sveltekit-reload>Sign in</a>
  </main>
{/if}
