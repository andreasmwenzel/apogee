<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { fieldTarget } from '../../world/survey.ts'
  let { f, target }: { f: Flight; target: NonNullable<ReturnType<typeof fieldTarget>> } = $props()
</script>

{#if f.walk}
  {@const scale = 44 / Math.max(12, Math.hypot(f.walk.x, f.walk.z))}
  {@const map = (n: number) => 50 + n * scale}
  {@const px = map(f.walk.x)}
  {@const py = map(f.walk.z)}
  {@const x = map(target.x)}
  {@const y = map(target.z)}

  <div class="surveyScreen">
    <svg viewBox="0 0 100 100" aria-label="Survey radar">
      <g fill="none" stroke="#bad5fc40" stroke-width=".5">
        <path d="M50 0V100 M0 50H100" />
        <circle cx="50" cy="50" r="20" />
        <circle cx="50" cy="50" r="40" />
      </g>
      <g transform={'rotate(' + ((f.walk.bearing ?? 0) * 180) / Math.PI + ' 50 50)'}>
        <path d="M46 54L50 45L54 54Z" fill="#ffad67" />
        <path d={'M' + px + ' ' + py + ' L' + x + ' ' + y} stroke="#85ffdc" stroke-dasharray="2 3" />
        <circle cx={x} cy={y} r={Math.max(3, 1.65 * scale)} stroke="#72ffd9" fill="#68f5be40" />
        <circle cx={px} cy={py} r="3" fill="white" />
      </g>
    </svg>
    <small>{target.collected ? 'Lander' : f.survey?.material}</small>
    <strong>
      {target.near ? (target.collected ? 'In range' : 'In reach') : target.distance.toFixed(1) + ' m'}
    </strong>
  </div>
{/if}
