<script lang="ts">
  import { useConvexClient } from 'convex-svelte'
  import { untrack } from 'svelte'
  import { report } from '../../../src/hosted/browser-reports.ts'
  import { ArrowLeft, ArrowRight } from 'lucide'
  import { create, type Catalog, type SystemColor } from '../../../src/hosted/api.ts'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import Choice from '../../../src/ui/kit/Choice.svelte'
  import RocketPreview from './RocketPreview.svelte'
  import { suggestStar } from './star-names'

  let {
    systems,
    connected,
    back,
    hosting,
    isDeveloper,
  }: {
    isDeveloper?: boolean
    hosting?: boolean
    systems: Catalog['systems']
    connected: boolean
    back: () => void
  } = $props()
  const suggestion = untrack(() => suggestStar(systems))
  const client = useConvexClient()
  const colors: SystemColor[] = ['red', 'blue', 'green']
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[colors[i], colors[j]] = [colors[j], colors[i]]
  }
  let name = $state('')
  let mode = $state<'Career' | 'Sandbox'>('Career')
  let color = $state<SystemColor | null>(null)
  let style = $state<'Personal' | 'Shared'>('Personal')
  let developerMode = $state(false)
  $effect(() => {
    if (mode !== 'Sandbox' || !isDeveloper) developerMode = false
  })
  let busy = $state(false)
  let error = $state('')
  const canSubmit = $derived(connected && !busy && !!name.trim() && !!color)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!canSubmit || !color) return
    busy = true
    error = ''
    try {
      if (
        await client.mutation(create, {
          name: name.trim(),
          mode: mode === 'Career' ? 'career' : 'sandbox',
          primaryColor: color,
          ...(mode === 'Sandbox' && isDeveloper && developerMode && { developerMode: true }),
          ...(hosting && style === 'Shared' && { shared: true }),
        })
      )
        back()
      else error = 'Change declined. Check the name or your access.'
    } catch (failure) {
      report('convex', 'systems:create', failure)
      error = 'Could not confirm the change. Check your list before retrying.'
    } finally {
      busy = false
    }
  }
</script>

<form class="workspace creation" onsubmit={submit}>
  <div class="intro">
    <button type="button" class="quiet" onclick={back} disabled={busy}>
      <Icon i={ArrowLeft} /> Solar systems
    </button>
    <h1>New solar system</h1>
    <label for="name">Solar system name</label>
    <input
      id="name"
      bind:value={name}
      required
      maxlength="40"
      placeholder={'e.g. ' + suggestion}
      disabled={busy}
    />
  </div>
  <div class="fields">
    <fieldset disabled={busy}>
      <legend>Game mode</legend>
      <Choice label="Game mode" choices={['Career', 'Sandbox']} bind:value={mode} disabled={busy} />
      <p>{mode === 'Career' ? 'Earn science to unlock new parts.' : 'Start with every part unlocked.'}</p>
    </fieldset>
    {#if isDeveloper && mode === 'Sandbox'}
      <fieldset disabled={busy}>
        <label class="developer"><input type="checkbox" bind:checked={developerMode} /> Developer mode</label>
        <p>Test physics in this system only. Flights stay off the Atlas.</p>
      </fieldset>
    {/if}
    {#if hosting}
      <fieldset disabled={busy}>
        <legend>Play style</legend>
        <Choice label="Play style" choices={['Personal', 'Shared']} bind:value={style} disabled={busy} />
        {#if style === 'Personal'}
          <p>You control time warp and reverts. All flights pause when you leave.</p>
          <p>Allow join requests anytime in Friends.</p>
        {:else}
          <p>
            Friends can fly without you. Time keeps passing while everyone is offline. Pilots pass control of
            time warp. Nobody can revert.
          </p>
        {/if}
      </fieldset>
    {/if}
    <fieldset disabled={busy}>
      <legend>System color</legend>
      <div class="swatches">
        {#each colors as shade (shade)}
          <label data-color={shade}>
            <input type="radio" name="color" required value={shade} bind:group={color} />
            <span>{shade}</span>
          </label>
        {/each}
      </div>
    </fieldset>
    <button class="primary" disabled={!canSubmit}>Create solar system <Icon i={ArrowRight} /></button>
    {#if !connected}<p role="status">Reconnecting…</p>{/if}
    {#if error}<p role="alert">{error}</p>{/if}
  </div>
  <RocketPreview {color} />
</form>

<style>
  .developer {
    display: flex;
    align-items: center;
    gap: 9px;
    cursor: pointer;
  }
  .developer input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--ap-accent);
  }
  .creation {
    grid-template-areas: 'intro preview' 'fields preview';
    row-gap: 0;
  }
  .intro {
    grid-area: intro;
    align-self: end;
  }
  .fields {
    grid-area: fields;
    align-self: start;
  }
  .creation :global(section) {
    grid-area: preview;
  }
  .quiet {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding-left: 0;
    margin-bottom: 0.5rem;
  }
  h1 {
    margin-bottom: 1.3rem;
  }
  p {
    font-size: 0.88rem;
    margin-top: 0.5rem;
  }
  .fields fieldset {
    margin-bottom: 1rem;
  }
  .swatches {
    display: flex;
    gap: 0.45rem;
  }
  .swatches label {
    position: relative;
    flex: 1;
    cursor: pointer;
  }
  .swatches span {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    justify-content: center;
    min-height: 44px;
    background: #091527eb;
    flex: 1;
    text-transform: capitalize;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    font-size: 0.95rem;
  }
  .swatches span::before {
    content: '';
    width: 0.85rem;
    height: 0.85rem;
    border-radius: 50%;
    background: var(--paint);
    box-shadow: 0 0 0 1px #ffffff59;
  }
  .swatches input {
    position: absolute;
    inset: 0;
    opacity: 0;
    width: 100%;
    height: 100%;
    cursor: inherit;
  }
  input:checked + span {
    border-color: white;
    box-shadow: inset 0 0 0 1px white;
    background: color-mix(in srgb, var(--paint) 16%, #091527);
  }
  input:focus-visible + span {
    outline: 2px solid white;
    outline-offset: 3px;
  }
  @media (max-width: 700px) {
    .creation {
      grid-template-columns: minmax(0, 1fr) minmax(134px, 35%);
      grid-template-areas: 'intro preview' 'fields fields';
      gap: 1rem 0.5rem;
    }
    .intro {
      align-self: center;
    }
    .intro h1 {
      font-size: clamp(1.65rem, 7vw, 2.5rem);
    }
    .intro .quiet {
      font-size: 0.9rem;
    }
  }
</style>
