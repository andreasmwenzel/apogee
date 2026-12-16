<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { dist } from '../components/model.ts'
  import { terraSites, closestSite } from '../../world/terra.ts'
  let { f, site }: { f: Flight; site: ReturnType<typeof closestSite> } = $props()
</script>

{#if f.walk}
  {@const dots = terraSites(f)}
  {@const { x, z } = f.walk}
  {@const scale = 42 / Math.max(90, Math.hypot(x, z), ...dots.map((p) => Math.hypot(p.x - x, p.z - z)))}
  {@const east = (n: number) => 50 + (n - x) * scale}
  {@const south = (n: number) => 50 + (n - z) * scale}
  <div class="surveyScreen">
    <svg viewBox="0 0 100 100" aria-label="Terra survey map">
      <g stroke="#bceaff38" fill="none" stroke-width=".5">
        <circle cx="50" cy="50" r="44" />
        <circle cx="50" cy="50" r="22" />
        <path d="M50 6V94M6 50H94" />
      </g>
      <g transform={'rotate(' + ((f.walk.bearing ?? 0) * 180) / Math.PI + ' 50 50)'}>
        <circle cx={east(0)} cy={south(0)} r="3.5" fill="none" stroke="#ffad67" stroke-width="1.4" />
        {#each dots as p}
          <circle
            cx={east(p.x)}
            cy={south(p.z)}
            r="2.6"
            stroke="#75efc4"
            fill={f.findings?.includes(p.id) ? '#75efc4' : '#12333f'}
          />
        {/each}
        <circle cx="50" cy="50" r="2.2" fill="white" />
      </g>
    </svg>
    <small>{site?.name ?? 'Survey complete'}</small>
    <strong>{site ? dist(site.distance) : '5 / 5'}</strong>
  </div>
{/if}
