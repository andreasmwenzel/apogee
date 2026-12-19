<script lang="ts">
  import { available } from '../../cooperative/protocol.ts'
  import type { AppState } from '../../app/profile.ts'
  import { ChevronsLeft, ChevronsRight } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { warpMode, warpRate } from './model.ts'
  let { s }: { s: AppState } = $props()
  const mode = $derived(warpMode(s.warp))
</script>

<div class="warp" role="group" aria-label="Time warp" data-mode={mode.toLowerCase() || 'real'}>
  {#if s.shared?.authority?.holder && !available(s.shared, 'warp')}
    <ActionButton a="warpStop" label="Return to 1×" disabled={s.warp === 1}>
      {warpRate(s.warp)} · 1×
    </ActionButton>
  {:else if !available(s.shared, 'warp')}<span title="Host controls time">{warpRate(s.warp)}</span>{:else}
    <ActionButton
      a="warpDown"
      i={ChevronsLeft}
      label="Slow time warp · ,"
      aria-keyshortcuts=","
      disabled={s.warp === 1}
    />
    <ActionButton
      a="warp"
      label={'Time warp ' + warpRate(s.warp) + (mode ? ' ' + mode : '') + ' · T cycles'}
      aria-keyshortcuts="T"
    >
      <b>{warpRate(s.warp)}</b>{#if mode}<small>{mode}</small>{/if}
    </ActionButton>
    <ActionButton a="warpUp" i={ChevronsRight} label="Speed up time warp · ." aria-keyshortcuts="." />{/if}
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
  /* Keep the arrows easy to tap even where the flight bar is compact. */
  @media (pointer: coarse) {
    .warp {
      gap: 2px;
    }
    .warp :global(button[data-do='warpDown']),
    .warp :global(button[data-do='warpUp']) {
      min-width: 44px;
      min-height: 44px;
      justify-content: center;
    }
  }
  /* The label names the mode. Rails warp also takes the accent color. */
  [data-mode='warp'] :global(button[data-do='warp']) {
    color: var(--ap-accent);
  }
</style>
