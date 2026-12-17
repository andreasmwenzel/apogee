<script lang="ts">
  import type { PilotChange, SolarSystem } from '../../hosted/api.ts'
  let {
    displayName,
    theme,
    save,
  }: {
    displayName: string
    theme: SolarSystem['theme']
    save: (change: PilotChange) => Promise<boolean>
  } = $props()
  const options = ['cobalt', 'mint', 'coral', 'violet'] as const
  let draft = $state<string>()
  let busy = $state(false)
  let error = $state('')
  let saved = $state(false)
  const value = $derived(draft ?? displayName)

  async function update(change: PilotChange) {
    if (busy) return
    busy = true
    error = ''
    saved = false
    try {
      if (!(await save(change))) throw Error()
      if ('displayName' in change) {
        draft = undefined
        saved = true
      }
    } catch {
      error =
        'displayName' in change
          ? 'Could not save. Your draft is still here.'
          : 'Could not save the theme. Try again.'
    } finally {
      busy = false
    }
  }
</script>

<section aria-label="Pilot preferences">
  <form
    onsubmit={(event) => {
      event.preventDefault()
      if (value.trim()) void update({ displayName: value.trim() })
    }}
  >
    <label for="pilot-name">Display name</label>
    <input
      id="pilot-name"
      {value}
      oninput={(e) => {
        draft = e.currentTarget.value
        saved = false
        error = ''
      }}
      disabled={busy}
      required
      maxlength="32"
      autocomplete="nickname"
    />
    <button class="save" disabled={busy || !value.trim()}>Save</button>
  </form>
  {#if saved}<p role="status">Display name saved.</p>{/if}
  <fieldset disabled={busy}>
    <legend>Interface theme</legend>
    {#each options as option}
      <button
        type="button"
        aria-pressed={theme === option}
        data-theme={option}
        onclick={() => update({ theme: option })}
      >
        {option}
      </button>
    {/each}
  </fieldset>
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  section {
    font: 15px/1.4 var(--ap-font);
    color: var(--ap-text);
  }
  form,
  fieldset {
    display: grid;
    gap: 7px;
    padding: 0;
    margin: 0;
    border: 0;
    min-width: 0;
  }
  form {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  fieldset {
    grid-template-columns: 1fr 1fr;
    margin-top: 18px;
  }
  label,
  legend {
    grid-column: 1/-1;
    color: var(--ap-muted);
    font-size: 14px;
    padding: 0;
  }
  legend {
    margin-bottom: 7px;
  }
  #pilot-name,
  button {
    border: 1px solid var(--ap-line);
    border-radius: 7px;
    color: var(--ap-text);
    background: var(--ap-space);
    padding: 0 12px;
    margin: 0;
    min-width: 0;
    min-height: 44px;
    font: inherit;
  }
  button.save {
    background: var(--ap-accent);
    color: var(--ap-space);
    font-weight: 650;
  }
  fieldset button {
    display: flex;
    align-items: center;
    justify-content: start;
    gap: 8px;
    text-transform: capitalize;
  }
  fieldset button::before {
    content: '';
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--ap-accent);
  }
  button[aria-pressed='true'] {
    background: var(--ap-selected);
    border-color: var(--ap-accent);
  }
  p {
    margin: 8px 0 0;
    color: var(--ap-accent);
    font: inherit;
    font-size: 14px;
    text-transform: none;
    letter-spacing: normal;
  }
  p[role='alert'] {
    color: #ffc490;
  }
</style>
