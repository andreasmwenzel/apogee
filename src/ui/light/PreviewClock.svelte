<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Play, Pause, RotateCcw } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { time } from '../components/model.ts'
  let { s }: { s: AppState } = $props()
</script>

<div class="previewClock group">
  <ActionButton
    a="previewPause"
    i={s.previewRate ? Pause : Play}
    label={s.previewRate ? 'Pause preview' : 'Play preview'}
  />
  <span title="Simulated time since launch. Preview resets when you leave the map.">
    Preview <b>+{time(s.previewTime)}</b>
  </span>
  {#each [1, 300, 1800] as n}
    <ActionButton a={'preview-' + n} aria-pressed={s.previewRate === n}>
      {n}×
    </ActionButton>
  {/each}
  <ActionButton a="previewReset" i={RotateCcw} label="Reset preview to launch" />
</div>
