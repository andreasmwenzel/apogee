<script lang="ts">
  import type { instruments } from './instruments.svelte.ts'
  import type { Approach } from './flight.ts'
  let {
    display,
    port,
    reserve,
    chapter,
  }: { display: ReturnType<typeof instruments>; chapter?: string; port: Approach['port']; reserve: number } =
    $props()
  const buttons = { left: '←', up: '↑', down: '↓', right: '→' }

  const paused = $derived(display.mode === 'paused')
</script>

<canvas class="ap-view"></canvas>
<canvas class="ap-sight" aria-hidden="true"></canvas>
<div class="ap-top">
  <div><small>{chapter || 'MERIDIAN  /  DOCKING'}</small><strong>{port.name}</strong></div>
  <div class="ap-rcs">
    <small>RCS <b>{display.fuel}%</b></small>
    <div><i style:width={display.fuel + '%'}></i></div>
    {#if reserve > 0}<span>+{Math.round(20 * reserve)}% launch reserve</span>{/if}
  </div>
  <button
    class="ap-pause"
    disabled={display.mode === 'ready' || display.mode === 'done'}
    aria-label={paused ? 'Resume docking' : 'Pause docking'}
  >
    {paused ? '▶' : 'Ⅱ'}
  </button>
  <button class="ap-exit" aria-label="Exit docking">×</button>
</div>
<div class="ap-controls">
  <div class="ap-steer">
    {#each Object.entries(buttons) as [action, symbol]}
      <button class:firing={display.firing.includes(action)} data-jet={action} aria-label={'Move ' + action}>
        {symbol}
      </button>
    {/each}
  </div>
  <div class="ap-axis">
    <button class:firing={display.firing.includes('boost')} data-jet="boost">Thrust <kbd>Space</kbd></button>
    <button class:firing={display.firing.includes('brake')} data-jet="brake">Brake <kbd>X</kbd></button>
  </div>
</div>
<div class="ap-instruments">
  <div>
    <small>Range</small><strong class="ap-distance">{display.distance}</strong><span class="ap-time">
      {display.time}
    </span>
  </div>
  <div>
    <small>Offset</small><strong class="ap-offset" style:color={display.offsetColor}>
      {display.offset}
    </strong><span>≤ {port.radius} m</span>
  </div>
  <div>
    <small>Closing</small><strong class="ap-speed" style:color={display.speedColor}>
      {display.speed}
    </strong><span>≤ {port.limit} m/s</span>
  </div>
</div>
<div class="ap-message">
  <strong style:color={display.color}>{display.title}</strong>
  <span>{display.detail}</span>
  <button hidden={display.mode !== 'ready' && !paused}>{paused ? 'Resume' : 'Begin approach'}</button>
</div>
