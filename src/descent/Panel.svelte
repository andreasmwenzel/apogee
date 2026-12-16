<script lang="ts">
  import type { instruments } from './instruments.svelte.ts'
  let {
    display,
    level,
    name,
    zone,
    chapter,
  }: {
    display: ReturnType<typeof instruments>
    chapter?: string
    level: number
    name: string
    zone: string
  } = $props()
  const readings = [
    ['x', 'To pad', 'm'],
    ['vx', 'Drift', 'm/s'],
    ['y', 'Altitude', 'm'],
    ['vy', 'Descent', 'm/s'],
    ['fuel', 'Fuel', '%'],
  ] as const
</script>

<canvas aria-label="Lunar landing approach"></canvas><canvas class="d-prediction"></canvas>
<div class="d-glass"></div>
<div class="d-chapter">
  <span>{chapter || 'Powered descent · 0' + (level + 1)}</span><strong>{name} / {zone}</strong>
</div>
<div class="d-actions">
  <button data-command="pause" disabled={display.done} aria-label="Pause flight">Ⅱ</button>
  <button data-command="exit" aria-label="Exit descent">×</button>
</div>
<div class="d-cue" class:urgent={display.urgent}>
  <span>{display.status}</span><strong>{display.headline}</strong>
  <div>{display.help}</div>
</div>
<div class="d-bottom" style:--tank={display.values.fuel + '%'}>
  <div class="d-readings">
    {#each readings as [key, label, unit]}<div>
        <span>{label}</span><b data-val={key} data-safe={display.safe[key]}>{display.values[key]}</b><small>
          {unit}
        </small>
      </div>{/each}
  </div>
  <div class="d-steer">
    <button
      data-key="left"
      class:pressed={display.pressed.left}
      class:target={display.steer === 'left'}
      aria-label="Steer left"
    >
      ← <kbd>A</kbd>
    </button><button
      data-key="right"
      class:pressed={display.pressed.right}
      class:target={display.steer === 'right'}
      aria-label="Steer right"
    >
      → <kbd>D</kbd>
    </button>
  </div>
  <button data-key="brake" class:pressed={display.pressed.brake} class:target={display.brake}>
    Brake <kbd>SPACE</kbd><i></i>
  </button>
</div>
<div class="d-hold" hidden={!display.paused}>
  <strong>Flight paused</strong>
  <p>{display.instructions}</p>
  <button data-command="resume">Resume</button><button data-command="exit">Leave flight</button>
</div>
