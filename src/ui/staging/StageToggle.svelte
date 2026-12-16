<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import type { StageAction } from '../../vehicle/staging.ts'
  import { Layers } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { stageHardware, stageSequence } from '../../vehicle/staging.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import { numberOf } from './model.ts'
  import StageRows from './StageRows.svelte'
  let {
    s,
    stats,
    sequence,
    moveStage,
  }: {
    s: AppState
    stats?: ReturnType<typeof draftPerformance>
    sequence?: StageAction[][]
    moveStage: MoveStage
  } = $props()
  const rows = $derived(
    sequence ?? (stats && stageSequence({ stages: stats.stack, ...stageHardware(s.config) }, true)),
  )
</script>

{#if rows?.length}
  <div class="stageToggle">
    <ActionButton
      a="stageList"
      i={Layers}
      size={17}
      label={s.showStages ? 'Hide stage sequence' : 'Show stage sequence'}
      aria-expanded={!!s.showStages}
      aria-controls={s.showStages ? 'stageRail' : undefined}
    >
      {numberOf(rows.length - 1 - (s.f ? rows.findIndex((row) => row.length) : 0))}
    </ActionButton>
    {#if s.showStages}<StageRows sequence={rows} f={s.f} {moveStage} compact />{/if}
  </div>
{/if}
