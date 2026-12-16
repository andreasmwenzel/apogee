<script lang="ts">
  import type { Flight as Craft } from '../../flight/sim.ts'
  import { manualCue, pitchGuide } from '../../flight/coach.ts'
  import ActionButton from '../components/ActionButton.svelte'
  let { f, cue }: { f: Craft; cue: NonNullable<ReturnType<typeof manualCue>> } = $props()
  const { title, pitch, prompt, urgent } = $derived(cue)
  const { error, projected, steer } = $derived(pitchGuide(f, pitch ?? 0))
  const offset = (value: number) => Math.max(-48, Math.min(48, value * 2))
</script>

<div id="tip" class={'pilotCue' + (urgent ? ' urgent' : '')}>
  <div>
    <strong aria-live="polite">{title}</strong>
    {#if pitch !== undefined}<span>Target {pitch}°</span>{/if}
  </div>
  {#if pitch !== undefined}<div class="cueControls">
      <ActionButton a="ccw" label="Hold to pitch left · A" class={steer < 0 ? 'correct' : ''}>A</ActionButton>
      <div class="pitchTrack" aria-hidden="true">
        <i style:left={50 + offset(projected) + '%'}></i>
        <b style:left={50 + offset(error) + '%'}></b>
      </div>
      <ActionButton a="cw" label="Hold to pitch right · D" class={steer > 0 ? 'correct' : ''}>D</ActionButton>
    </div>{/if}
  <span>{prompt}</span>
</div>
