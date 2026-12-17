<script lang="ts">
  import { onMount } from 'svelte'
  import { terra } from '../../../src/render/worlds.ts'
  import { mapLabel, systemMap } from './system-map'

  let { time = 0 }: { time?: number } = $props()
  let canvas: HTMLCanvasElement
  let viewer = $state.raw<ReturnType<typeof systemMap>>()

  function draw() {
    viewer?.draw(time)
  }
  $effect(draw)
  onMount(() => {
    viewer = systemMap(canvas)
    const size = new ResizeObserver(draw)
    size.observe(canvas)
    terra?.addEventListener('load', draw)
    return () => {
      size.disconnect()
      terra?.removeEventListener('load', draw)
      viewer?.dispose()
    }
  })
</script>

<div role="img" aria-label={mapLabel}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>

<style>
  div {
    position: relative;
    width: 100%;
    flex: 1;
    min-height: 0;
    margin: 0 auto 0.75rem;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
