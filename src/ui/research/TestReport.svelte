<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { dist } from '../components/model.ts'
  import { projectById } from '../../progress/career.ts'
  let { f }: { f: Flight } = $props()
  const run = $derived(f.testFlight)
</script>

{#if run}
  <div class="testResults">
    {#if run.number}<span>
        Test flight {run.number} · {dist(run.terraPeak ?? 0)}
        <b>
          {(run.terraPeak ?? 0) > (run.previous ?? 0) ? 'Personal best' : 'Best ' + dist(run.previous ?? 0)}
        </b>
      </span>{/if}
    {#each run.earned as id}
      <span>
        {projectById[id].name} <b>+{projectById[id].points} science</b>
      </span>
    {/each}
    {#each run.separations as stage}
      <span>
        {stage.name} · {Math.round(stage.t ?? 0)} s
        <b>{Math.round((100 * stage.fuel) / stage.full)}% left</b>
      </span>
    {/each}
  </div>
{/if}
