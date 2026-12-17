<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import type { Snippet } from 'svelte'
  import { X, Copy, CircleDot } from 'lucide'
  import type { AppState } from '../../app/profile.ts'
  import { routes, type Pipe, type Port, fuelPump } from '../../vehicle/plumbing.ts'
  import { anchors, pumpSpan, withinReach } from '../../vehicle/assembly.ts'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    s,
    ports,
    pipes,
    pipeList,
    close,
    mirror = $bindable(),
  }: {
    pipes: Pipe[]
    pipeList: Snippet
    mirror: boolean
    s: AppState
    ports: Port[]
    close: () => void
  } = $props()
  let source = $state(-1)
  let hover = $state(-1)
  let cursor = $state<{ x: number; y: number }>()
  let overlay: HTMLDivElement
  const touch = new MediaQuery('(pointer: coarse)')
  const positions = $derived.by(() => {
    const points: { x: number; y: number }[] = []
    if (s.bay?.config !== s.config) return points
    for (const p of s.bay?.ports ?? []) {
      const gap = touch.current ? 46 : 33
      let y = p.y
      let offset = 0
      while (points.some((q) => Math.hypot(q.x - p.x, q.y - y) < gap - 1)) {
        offset++
        y = p.y + (offset % 2 ? -1 : 1) * Math.ceil(offset / 2) * gap
      }
      points.push({ x: p.x, y })
    }
    return points
  })
  const sources = $derived(
    ports.flatMap((p, i) =>
      i === source || (mirror && p.j >= 0 && p.i === ports[source]?.i && p.j === ports[source]?.j) ? [i] : [],
    ),
  )
  const symmetry = $derived(ports.some((p) => p.copies > 1))
  const proposed = $derived(routes(ports, source, hover, mirror))
  const points = $derived(anchors(s.config))
  const spans = $derived(ports.map((_, i) => pumpSpan(points, routes(ports, source, i, mirror))))
  const conflict = $derived(source >= 0 && hover >= 0 && hover !== source && !proposed.length)
  const installed = $derived(
    pipes.map((link) => ({
      from: ports.findIndex((p) => p.id === link.from),
      to: ports.findIndex((p) => p.id === link.to),
    })),
  )
  function duplicate(i: number) {
    return routes(ports, source, i, mirror).some((p) =>
      installed.some((q) => (p.from === q.from && p.to === q.to) || (p.to === q.from && p.from === q.to)),
    )
  }
  function move(e: PointerEvent) {
    const rect = overlay.getBoundingClientRect()
    cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    if (e.target instanceof Element && e.target.id === 'scene') {
      hover = s.bay?.pickPort?.(cursor.x, cursor.y) ?? -1
      return
    }
    hover = Number(
      (e.target instanceof Element && e.target.closest<HTMLElement>('[data-port]')?.dataset.port) ?? -1,
    )
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      if (source >= 0) source = -1
      else close()
    }
  }
  const current = $derived(s.config)
  $effect(() => {
    if (current) {
      source = -1
      hover = -1
      cursor = undefined
    }
  })
</script>

<svelte:window onpointermove={move} onkeydowncapture={key} />
<div class="buildTools group" id="pipeTool">
  {#if symmetry}
    <ActionButton
      i={Copy}
      aria-pressed={mirror}
      label="Mirror pumps on matching tanks"
      onclick={() => (mirror = true)}
    >
      Symmetry
    </ActionButton>
    <ActionButton
      i={CircleDot}
      aria-pressed={!mirror}
      label="Connect individual tanks"
      onclick={() => (mirror = false)}
    >
      Single
    </ActionButton>
  {/if}
  <ActionButton i={X} label="Close fuel pump tool" onclick={close}>Done</ActionButton>
  <small aria-live="polite">
    {#if source < 0}Select source tank · {fuelPump.reach} m reach
    {:else if conflict}Choose Single for side to side
    {:else if duplicate(hover)}Already connected
    {:else if proposed.length && !withinReach(spans[hover])}Out of reach · {Math.ceil(spans[hover] * 100) /
        100} / {fuelPump.reach} m
    {:else if proposed.length}
      {spans[hover].toFixed(1)} m · {proposed.length}× pump · {proposed.length * fuelPump.rate} kg/s · {proposed.length *
        fuelPump.dry} kg
    {:else}From {ports[source]?.name} · Select destination{/if}
  </small>
</div>
<div class="panel library pipePanel">
  <div class="spec">
    <h2>Fuel pumps</h2>
    <small>{fuelPump.rate} kg/s · {fuelPump.dry} kg · {fuelPump.reach} m</small>
  </div>
  <div class="tankList">
    {#each ports as port, i}
      <button
        type="button"
        data-port={i}
        class:chosen={sources.includes(i)}
        class:far={!withinReach(spans[i])}
        onfocus={() => (hover = i)}
        onclick={() => overlay.querySelector<HTMLButtonElement>('[data-port="' + i + '"]')?.click()}
      >
        <b>{i + 1}</b>{port.name}{port.j < 0 ? '' : ' · ' + (port.copy + 1) + '/' + port.copies}
      </button>
    {/each}
  </div>
  {#if installed.length}
    {@render pipeList()}
    <small>Tap a route to reverse it. × removes it.</small>
  {:else}
    <small>
      Connect two numbered tanks. The pump moves fuel toward the arrow until the receiving tank fills or the
      source runs dry.
    </small>
  {/if}
</div>
<div class="pipeOverlay" bind:this={overlay}>
  <svg width="100%" height="100%" aria-hidden="true">
    <defs>
      <marker id="pipeArrow" markerWidth="5" markerHeight="6" refX="2.5" refY="3" orient="auto">
        <path d="M0 0L5 3L0 6Z" fill="#8ff6de" />
      </marker>
    </defs>
    {#each positions as p, i}
      {@const pin = s.bay?.ports?.[i]}
      {#if pin && p.y !== pin.y}<line
          x1={pin.x}
          y1={pin.y}
          x2={p.x}
          y2={p.y}
          stroke="#fff"
          stroke-dasharray="2 3"
        />{/if}
    {/each}
    {#each [...installed, ...proposed] as link, i}
      {@const a = positions[link.from]}
      {@const b = positions[link.to]}
      {#if a && b}
        {@const path =
          'M' + a.x + ' ' + a.y + ' L' + (a.x + b.x) / 2 + ' ' + (a.y + b.y) / 2 + ' L' + b.x + ' ' + b.y}
        <path d={path} stroke="#061829" stroke-width="7" />
        <path
          d={path}
          class:pending={i >= installed.length}
          class:far={!withinReach(pumpSpan(points, [link]))}
          stroke="#8ff6de"
          stroke-width="3"
          marker-mid="url(#pipeArrow)"
        />
      {/if}
    {/each}
    {#if positions[source] && cursor && hover < 0}
      {#each sources as i}
        <line
          class="pending"
          x1={positions[i].x}
          y1={positions[i].y}
          x2={cursor.x}
          y2={cursor.y}
          stroke="#8ff6de"
          stroke-width="3"
        />{/each}
    {/if}
  </svg>
  {#each positions as p, i}
    {@const port = ports[i]}
    {@const canJoin =
      source >= 0 && routes(ports, source, i, mirror).length && !duplicate(i) && withinReach(spans[i])}
    <button
      type="button"
      data-port={i}
      data-do={canJoin ? 'pipe-connect-' + source + '-' + i + '-' + (mirror ? 'all' : 'one') : undefined}
      style:left={p.x + 'px'}
      style:top={p.y + 'px'}
      title={port.name + ' · Tank ' + (i + 1)}
      aria-label={'Tank ' + (i + 1) + ' · ' + port.name}
      class:origin={proposed.length ? proposed.some((link) => link.from === i) : sources.includes(i)}
      class:far={!withinReach(spans[i])}
      class:target={proposed.some((link) => link.to === i)}
      onclick={() => {
        if (source < 0) source = i
        else if (source === i) source = -1
        else if (!canJoin) hover = i
      }}
      onfocus={() => (hover = i)}
    >
      {i + 1}
    </button>
  {/each}
</div>

<style>
  :global(#hud) .pipeOverlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }
  .pipeOverlay button {
    pointer-events: auto;
    position: absolute;
    translate: -50% -50%;
    border-radius: 50%;
    width: 29px;
    height: 29px;
    min-height: 0;
    padding: 0;
    font: 600 12px var(--mono);
    border: 2px solid #a4eee5;
    color: white;
    background: #102d36;
    box-shadow: 0 0 0 3px #061829b3;
  }
  .pipeOverlay button.origin {
    background: #ffac61;
    color: #191f26;
    border-color: #ffe3b4;
  }
  .pipeOverlay button:hover,
  .pipeOverlay button.target {
    color: #051b23;
    background: #8ff6de;
  }
  #pipeTool {
    z-index: 6;
  }
  #pipeTool :global(button[aria-pressed='true']) {
    background: var(--ap-selected);
    color: var(--ap-accent);
  }
  @media (max-width: 510px) {
    #pipeTool small {
      left: 50%;
      translate: -50%;
    }
  }
  #pipeTool small {
    position: absolute;
    top: calc(100% + 6px);
    width: max-content;
    border: none;
    padding: 5px 9px;
    background: #071524ef;
    border-radius: 6px;
    color: #ecf7ff;
  }
  .pipePanel {
    overflow: auto;
    scrollbar-width: thin;
    gap: 10px;
  }
  .spec {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .spec h2 {
    font-size: 17px;
  }
  .pipePanel small {
    font-size: 12px;
    line-height: 1.4;
    color: #aac4d6;
  }
  .tankList {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }
  .tankList button {
    font-size: 12px;
    justify-content: start;
    min-height: 33px;
    border: var(--line);
    padding: 4px 7px;
    gap: 7px;
  }
  .tankList button.chosen {
    background: #67402c;
    color: #ffd9ae;
  }
  .tankList b {
    color: #9aebd8;
    font: 13px var(--mono);
  }
  @media (pointer: coarse) {
    .pipeOverlay button,
    .tankList button,
    #pipeTool :global(button) {
      min-width: 44px;
      min-height: 44px;
    }
  }
  @media (max-width: 490px) {
    #pipeTool :global(button svg) {
      display: none;
    }
    #pipeTool :global(button) {
      padding-inline: 6px;
    }
  }
  .pipeOverlay button.far,
  .tankList button.far {
    color: #ffc3aa;
    background: #45282a;
    border-color: #ef9474;
  }
  path.far {
    stroke: #ef9474;
  }
  .pending {
    stroke-dasharray: 6 3;
  }
</style>
