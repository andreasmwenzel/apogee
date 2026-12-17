<script lang="ts">
  import { onMount } from 'svelte'
  import { RotateCcw, Minus, Plus, Rotate3D } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import type { SystemColor } from '../../../src/hosted/api.ts'
  import type { preview } from './rocket-preview'

  let { color }: { color: SystemColor | null } = $props()
  let canvas: HTMLCanvasElement
  let viewer = $state.raw<ReturnType<typeof preview>>()
  let failed = $state(false)
  let yaw = $state(-0.18)
  let tilt = $state(0.08)
  let zoom = $state(1)
  let pointer: { id: number; x: number; y: number } | undefined

  function reset() {
    yaw = -0.18
    tilt = 0.08
    zoom = 1
  }
  function rotate(dx: number, dy: number) {
    yaw += dx
    tilt = Math.max(-1.45, Math.min(1.45, tilt + dy))
  }
  function drag(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return
    rotate((event.clientX - pointer.x) * 0.014, (event.clientY - pointer.y) * 0.012)
    pointer.x = event.clientX
    pointer.y = event.clientY
  }
  function key(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') rotate(-0.25, 0)
    else if (event.key === 'ArrowRight') rotate(0.25, 0)
    else if (event.key === 'ArrowUp') rotate(0, -0.2)
    else if (event.key === 'ArrowDown') rotate(0, 0.2)
    else if (event.key === 'Home') reset()
    else return
    event.preventDefault()
  }
  function draw() {
    try {
      viewer?.draw(color, yaw, tilt, zoom)
    } catch {
      failed = true
    }
  }
  $effect(draw)
  onMount(() => {
    let closed = false
    const size = new ResizeObserver(draw)
    void import('./rocket-preview')
      .then(({ preview }) => {
        if (closed) return
        viewer = preview(canvas)
        size.observe(canvas)
      })
      .catch(() => {
        failed = true
      })
    return () => {
      closed = true
      size.disconnect()
      viewer?.dispose()
    }
  })
</script>

<section aria-label="Rocket preview">
  <button
    type="button"
    class="turntable"
    aria-label="Rotate rocket with drag or arrow keys"
    disabled={!viewer || failed}
    onkeydown={key}
    onpointerdown={(e) => {
      if (pointer || e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }}
    onpointermove={drag}
    onlostpointercapture={(e) => {
      if (pointer?.id === e.pointerId) pointer = undefined
    }}
  >
    <canvas bind:this={canvas}></canvas>
    {#if failed || !viewer}<span>{failed ? 'Preview unavailable' : 'Loading rocket…'}</span>{/if}
  </button>
  {#if viewer && !failed}
    <div class="tools">
      <span><Icon i={Rotate3D} /> Drag to rotate</span>
      <button
        type="button"
        aria-label="Zoom out"
        disabled={zoom <= 0.6}
        onclick={() => (zoom = Math.max(0.6, zoom - 0.2))}
      >
        <Icon i={Minus} />
      </button>
      <button type="button" aria-label="Reset view" onclick={reset}><Icon i={RotateCcw} /></button>
      <button
        type="button"
        aria-label="Zoom in"
        disabled={zoom >= 2}
        onclick={() => (zoom = Math.min(2, zoom + 0.2))}
      >
        <Icon i={Plus} />
      </button>
    </div>
  {/if}
</section>

<style>
  section {
    min-width: 0;
    display: grid;
    grid-template-rows: 1fr auto;
    place-items: center;
    position: relative;
  }
  .turntable {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 22rem;
    cursor: grab;
    touch-action: none;
    padding: 0;
    background: radial-gradient(closest-side, #98caff12, transparent);
  }
  .turntable:active {
    cursor: grabbing;
  }
  .turntable:hover:not(:disabled) {
    box-shadow: none;
    filter: none;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .tools,
  span {
    display: flex;
    align-items: center;
  }
  .tools {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #091729e6;
  }
  span {
    font-size: 0.85rem;
    gap: 0.4rem;
    padding: 0 0.8rem;
    color: var(--muted);
  }
  .tools button {
    padding: 0;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
  }
  @media (max-width: 700px) {
    section {
      grid-area: preview;
    }
    .turntable {
      min-height: 0;
    }
    .tools {
      position: absolute;
      bottom: 0;
    }
    .tools span {
      display: none;
    }
    .tools button {
      width: 40px;
    }
    canvas {
      height: calc(100% - 45px);
    }
  }
</style>
