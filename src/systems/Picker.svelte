<script lang="ts">
  import { onMount, tick } from 'svelte'
  import type { Catalog } from '../../server/systems.ts'
  import Orbit from './Orbit.svelte'

  let catalog = $state<Catalog>()
  let selected = $derived(catalog?.systems.find((system) => system.selected))
  let creating = $state(false)
  let name = $state('')
  let mode = $state('career')
  let busy = $state(false)
  let connection = $state('Connecting…')
  let error = $state('')
  let field = $state<HTMLInputElement>()
  let view = ''
  let events: EventSource
  let ended = $state(false)

  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })

  function leave() {
    catalog = undefined
    name = ''
    error = ''
    view = ''
    events.close()
    ended = true
    connection = 'Session ended'
  }

  onMount(() => {
    events = new EventSource('/systems/events')
    events.onmessage = (event) => {
      if (view && view !== event.lastEventId) return leave()
      view = event.lastEventId
      catalog = JSON.parse(event.data)
      connection = 'Live'
    }
    events.addEventListener('signedout', leave)
    events.addEventListener('unavailable', () => {
      events.close()
      catalog = undefined
      connection = 'Solar systems are unavailable. Reload to retry.'
    })
    events.onerror = () => {
      catalog = undefined
      if (events.readyState === EventSource.CLOSED) return leave()
      connection = 'Reconnecting…'
    }
    function hide() {
      events.close()
      catalog = undefined
      name = ''
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload()
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    return () => {
      events.close()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
    }
  })

  async function change(values: Record<string, string>) {
    if (!catalog || busy) return
    busy = true
    error = ''
    try {
      const response = await fetch('/systems', {
        method: 'POST',
        body: new URLSearchParams({ view, ...values }),
      })
      if (response.status === 401 || response.status === 403) return leave()
      if (!response.ok) throw new Error()
      name = ''
      mode = 'career'
      creating = false
    } catch {
      error = 'Could not confirm the change. Check your list before retrying.'
    } finally {
      busy = false
    }
  }

  async function start() {
    creating = true
    error = ''
    await tick()
    field?.focus()
  }
</script>

<header>
  <a href="/" class="logo"><img alt="" src="/mark.svg" width="42" height="38" />APOGEE</a>
  <nav>
    {#if ended}
      <a href="/">Sign in</a>
    {:else}
      <a href="/account">{catalog?.pilot ?? 'Pilot account'}</a>
      <form method="post" action="/logout"><button class="quiet">Sign out</button></form>
    {/if}
  </nav>
</header>
<main>
  <div class="title">
    <h1>Solar systems</h1>
    <span role="status" class:live={!!catalog}>{connection}</span>
  </div>
  {#if catalog}
    <div class="workspace">
      <section aria-label="Your solar systems">
        {#each catalog.systems as system (system.id)}
          <button
            class="system"
            aria-pressed={system.selected}
            disabled={busy}
            onclick={() => (system.selected ? (creating = false) : change({ id: system.id }))}
          >
            <span class="planet" class:sandbox={system.mode === 'sandbox'}></span>
            <span class="label">{system.name}<small>{system.mode}</small></span>
            {#if system.selected}<span class="check" aria-label="Selected">✓</span>{/if}
          </button>
        {:else}
          <h2>Your first solar system</h2>
          <p>
            Choose a name and a game mode. Each solar system starts at the current time and pauses while
            you’re away.
          </p>
        {/each}
        {#if catalog.systems.length}
          <button class="new" disabled={busy || creating} onclick={start}>＋ New solar system</button>
        {/if}
      </section>
      <section class="detail" aria-label="System details">
        <Orbit />
        <div class="content">
          {#if creating || !selected}
            <form
              onsubmit={(e) => {
                e.preventDefault()
                if (name.trim()) void change({ name: name.trim(), mode })
              }}
            >
              <label for="name">Solar system name</label>
              <input
                id="name"
                bind:this={field}
                bind:value={name}
                maxlength="40"
                required
                placeholder="e.g. Kepler"
                autocomplete="off"
                disabled={busy}
              />
              <fieldset disabled={busy}>
                <legend>Game mode</legend>
                <label><input type="radio" value="career" bind:group={mode} /> Career</label>
                <label><input type="radio" value="sandbox" bind:group={mode} /> Sandbox</label>
              </fieldset>
              <div class="actions">
                <button class="primary" disabled={busy || !name.trim()}>Create solar system</button>
                {#if selected}<button
                    type="button"
                    class="quiet"
                    disabled={busy}
                    onclick={() => {
                      creating = false
                      error = ''
                    }}
                  >
                    Cancel
                  </button>{/if}
              </div>
            </form>
          {:else}
            <small>Selected solar system</small>
            <h2>{selected.name}</h2>
            <dl>
              <div>
                <dt>Game mode</dt>
                <dd class="mode">{selected.mode}</dd>
              </div>
              <div>
                <dt>System time</dt>
                <dd>
                  <time datetime={new Date(selected.systemTime * 1000).toISOString()}>
                    {date.format(selected.systemTime * 1000)} UTC
                  </time>
                </dd>
              </div>
            </dl>
          {/if}
          {#if error}<p role="alert">{error}</p>{/if}
        </div>
      </section>
    </div>
    <footer>
      Only your selection and system details sync here. <a href="/play">Play with local saves ↗</a>
    </footer>
  {/if}
</main>
