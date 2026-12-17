<script lang="ts">
  import { useConvexClient } from 'convex-svelte'
  import { create, type Create } from '../../../src/hosted/api.ts'
  import { report } from '../../../src/hosted/browser-reports.ts'
  import Orbit from './Orbit.svelte'

  let { connected }: { connected: boolean } = $props()
  const client = useConvexClient()
  let name = $state('')
  let mode = $state<Create['mode']>('career')
  let busy = $state(false)
  let error = $state('')
  const canSubmit = $derived(connected && !busy && !!name.trim())

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!canSubmit) return
    busy = true
    error = ''
    try {
      if (await client.mutation(create, { name: name.trim(), mode })) name = ''
      else error = 'Change declined. Check the name or your access.'
    } catch (failure) {
      report('convex', 'systems:create', failure)
      error = 'Could not confirm the change. Check your list before retrying.'
    } finally {
      busy = false
    }
  }
</script>

<section class="detail" aria-label="New solar system">
  <Orbit />
  <form class="content" onsubmit={submit}>
    <label for="name">Solar system name</label>
    <input id="name" bind:value={name} required maxlength="40" placeholder="e.g. Kepler" disabled={busy} />
    <fieldset disabled={busy}>
      <legend>Game mode</legend>
      <label><input type="radio" value="career" bind:group={mode} /> Career</label>
      <label><input type="radio" value="sandbox" bind:group={mode} /> Sandbox</label>
    </fieldset>
    <button class="primary" disabled={!canSubmit}>Create solar system</button>
    {#if error}<p role="alert">{error}</p>{/if}
  </form>
</section>
