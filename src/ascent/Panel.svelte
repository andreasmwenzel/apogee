<script lang="ts">
  import type { instruments } from './instruments.svelte.ts'
  let {
    display,
    name,
    chapter,
    goal,
  }: { display: ReturnType<typeof instruments>; name: string; chapter?: string; goal: string } = $props()
</script>

<div class="a-strip">
  <div>
    <b class="a-chapter">{chapter || '01  /  ASCENT'}</b>
    <div class="a-name">{name}</div>
  </div>
  <div class="a-steps">
    {#each ['Climb', 'Coast', 'Burn'] as stage, i}<span
        class:current={i === display.step}
        class:done={i < display.step}
      >
        <i>0{i + 1}</i>
        {stage}
      </span>{/each}
  </div>
  <button class="a-pause" aria-label="Pause">
    <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor">
      <path d="M5 3h3v14H5zm7 0h3v14h-3z" />
    </svg>
  </button>
</div>
<div class="a-data">
  <div class="a-clock">{display.clock}</div>
  <small>Altitude</small><strong class="a-alt">{display.alt}</strong>
  <small>Speed</small><strong class="a-speed">{display.speed}</strong>
  <small>High point</small><strong class="a-apo">{display.apo}</strong>
  <small class="a-tank">{display.tank}</small><strong class="a-fuel">{display.fuel}</strong>
  <div class="a-meter"><i style:transform={'scaleX(' + display.fraction + ')'}></i></div>
</div>
<div class="a-plan">
  <small class="a-goalLabel">{goal}</small>
  <svg viewBox="0 0 204 115">
    <path class="a-sky" d="M0 110 Q102 90 204 110 V115 H0Z" />
    <path class="a-goal" d="M0 22H204" />
    <path class="a-history" d={display.history} /><path class="a-trace" d={display.trace} />
    <circle class="a-current" r="4" cx={display.x} cy={display.y} />
  </svg>
  <small>Coast if cut now</small>
</div>
<div class="a-count">{display.count}</div>
<div class="a-bottom">
  <div class="a-guide">
    <small class="a-status">{display.status}</small><strong class="a-tip">{display.tip}</strong>
    <div class="a-tape">
      <div class="a-axis">
        <div class="a-band" style:left={display.left + '%'} style:width={display.width + '%'}></div>
        <div class="a-needle" style:left={display.pitch + '%'}></div>
      </div>
      <div class="a-labels"><span>{display.low}</span><b>{display.middle}</b><span>{display.high}</span></div>
    </div>
  </div>
  <div class="a-controls">
    <button class="a-left" aria-label="Pitch left"><span>◀</span><kbd>A</kbd></button>
    <button class="a-right" aria-label="Pitch right"><kbd>D</kbd><span>▶</span></button>
    <button class="a-action" hidden={!display.action}><span>{display.action}</span><kbd>SPACE</kbd></button>
  </div>
</div>
<div class="a-cover" hidden={!display.paused}>
  <div>
    <small>Mission paused</small>
    <h2>Flight on hold</h2>
    <p>
      Follow the green band with A and D or drag the pitch scale. Separate boosters with Space. At ignition,
      hold Space to accelerate, then release in the green band.
    </p>
    <button class="a-resume">Resume flight</button><button class="a-exit">Leave flight</button>
  </div>
</div>
