<script lang="ts">
  import { useConvexClient } from 'convex-svelte'
  import { setTheme, type SolarSystem } from '../../../src/hosted/api.ts'
  let { theme }: { theme: SolarSystem['theme'] } = $props()
  const options = ['cobalt', 'mint', 'coral', 'violet'] as const
  const client = useConvexClient()
  let busy = $state(false)
  let error = $state(false)
  async function choose(theme: SolarSystem['theme']) {
    busy = true
    try {
      error = !(await client.mutation(setTheme, { theme }))
    } catch {
      error = true
    } finally {
      busy = false
    }
  }
</script>

<h2>Preferences</h2>
<fieldset disabled={busy}>
  <legend>Interface theme</legend>
  {#each options as option}
    <button aria-pressed={theme === option} data-theme={option} onclick={() => choose(option)}>
      {option}
    </button>
  {/each}
</fieldset>
{#if error}<p role="alert">Could not save the theme. Try again.</p>{/if}

<style>
  h2 {
    margin-top: 2rem;
  }
  fieldset {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem;
  }
  button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    text-transform: capitalize;
    border: 1px solid var(--line);
    background: #0b1729;
  }
  button::before {
    content: '';
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 50%;
    background: var(--ap-accent);
  }
  button[aria-pressed='true'] {
    background: var(--ap-selected);
    border-color: var(--ap-accent);
  }
</style>
