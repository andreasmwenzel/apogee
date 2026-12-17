<script lang="ts">
  import PartInspector from './inspection/PartInspector.svelte'
  import type { AppState } from '../app/profile.ts'
  import type { MoveStage, EditNode } from '../app/controllers.ts'
  import Assembly from './assembly/Assembly.svelte'
  import Chart from './map/Chart.svelte'
  import Flight from './flight/Flight.svelte'
  import Pad from './launchpad/Pad.svelte'

  let { s, moveStage, editNode }: { s: AppState; moveStage: MoveStage; editNode: EditNode } = $props()
</script>

{#if s.view === 'build'}
  <Assembly {s} {moveStage} />
{:else if s.view === 'map'}
  <Chart {s} {editNode} />
{:else if s.f}
  <Flight {s} {moveStage} />
{:else}
  <Pad {s} {moveStage} />
{/if}
{#if s.partMenu && !s.clean && s.view !== 'map' && !s.f?.eva && !s.dragPart}
  {#key s.partMenu}<PartInspector {s} />{/key}
{/if}
