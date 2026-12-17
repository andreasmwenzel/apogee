<script lang="ts">
  import { onMount } from 'svelte'
  import Horizon from './Horizon.svelte'
  import { loadAssets } from './load-assets'

  let { view, name, done }: { view: string; name: string; done: () => void } = $props()
  let progress = $state(0)
  let failed = $state(false)
  let controller: AbortController

  async function start() {
    controller = new AbortController()
    failed = false
    progress = 0
    try {
      await loadAssets(controller.signal, (value) => (progress = value))
    } catch {
      controller.abort()
      failed = true
      return
    }
    if (controller.signal.aborted) return
    try {
      sessionStorage.setItem('apogee-ready', view)
    } catch {
      // A storage-restricted tab can still use the browser's HTTP cache.
    }
    done()
  }

  onMount(() => {
    try {
      if (sessionStorage.getItem('apogee-ready') === view) return done()
    } catch {}
    void start()
    return () => controller.abort()
  })
</script>

<Horizon>
  <div>
    {#if failed}
      <p role="alert">Couldn’t load flight systems.</p>
      <button class="primary" onclick={start}>Try again</button>
    {:else}
      <strong>Welcome, {name}</strong>
      <progress aria-label="Loading flight systems" value={progress}></progress>
      <p role="status">Loading flight systems · {Math.round(progress * 100)}%</p>
    {/if}
  </div>
</Horizon>

<style>
  div {
    text-align: center;
    width: min(85vw, 22rem);
  }
  strong {
    display: block;
    font-size: 1.2rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  progress {
    width: 85%;
    display: block;
    height: 0.45rem;
    margin: 0.8rem auto;
    accent-color: var(--ap-accent);
  }
  button {
    margin-top: 0.6rem;
  }
</style>
