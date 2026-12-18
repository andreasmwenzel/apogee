<script lang="ts">
  import type { Rehearsal } from '../../vehicle/rehearsal.ts'
  let { run }: { run: Rehearsal } = $props()
  const max = $derived(Math.max(1, run.atmosphere, ...run.samples))
  const points = $derived(
    run.samples
      .map((alt, i) => [(i * 400) / Math.max(1, run.samples.length - 1), 90 - (80 * alt) / max].join(','))
      .join(' '),
  )
</script>

<svg viewBox="0 0 400 100" role="img" aria-label="Altitude over time, with a dashed atmospheric boundary">
  <defs>
    <linearGradient id="trace" x1="0" x2="0" y1="0" y2="1">
      <stop stop-color="var(--ap-accent)" stop-opacity=".35" />
      <stop offset="1" stop-color="var(--ap-accent)" stop-opacity=".02" />
    </linearGradient>
  </defs>
  {#each [10, 30, 50, 70, 90] as y}
    <path d={'M0 ' + y + 'h400'} stroke="#b4e2ff21" />
  {/each}
  {#if run.atmosphere}<path
      d={'M0 ' + (90 - (80 * run.atmosphere) / max) + 'h400'}
      stroke="#ffac5c"
      stroke-dasharray="5 5"
    />{/if}
  <polygon points={'0,90 ' + points + ' 400,90'} fill="url(#trace)" />
  <polyline {points} stroke="var(--ap-accent)" fill="none" stroke-width="2" />
</svg>
