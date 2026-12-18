<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { ChevronsLeft, ChevronsRight } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { warpMode, warpRate } from './model.ts'
  let { s }: { s: AppState } = $props()
  const mode = $derived(warpMode(s.warp))
</script>

<div class="warp" role="group" aria-label="Time warp" data-mode={mode.toLowerCase() || 'real'}>
  <ActionButton a="warpDown" i={ChevronsLeft} label="Slow time warp · ," disabled={s.warp === 1} />
  <ActionButton a="warp" label="Cycle time warp · T">
    <b>{warpRate(s.warp)}</b>{#if mode}<small>{mode}</small>{/if}
  </ActionButton>
  <ActionButton a="warpUp" i={ChevronsRight} label="Speed up time warp · ." />
</div>

<style>
  .warp {
    display: flex;
    align-items: center;
  }
  .warp :global(button) {
    font-variant-numeric: tabular-nums;
  }
  .warp :global(button[data-do='warp']) {
    min-width: 4.5em;
    justify-content: center;
    gap: 5px;
  }
  b {
    font: 14px var(--mono);
  }
  small {
    font-size: 11px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  [data-mode='warp'] :global(button[data-do='warp']) {
    color: var(--ap-accent);
  }
  [data-mode='physics'] :global(button[data-do='warp']) {
    color: #ffcb8f;
  }
</style>
