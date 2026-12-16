<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Minus, Plus, Scan, Maximize, Minimize } from 'lucide'
  import ActionButton from './ActionButton.svelte'
  let { s, map = false }: { s: AppState; map?: boolean } = $props()
</script>

<div class="camera">
  <div class="group">
    <ActionButton a="out" i={Minus} label="Zoom out" />
    <ActionButton a="resetZoom" i={map ? Scan : null} label="Reset camera" class="zoom">
      {map ? null : Number(s.zoom.toFixed(2)) + '×'}
    </ActionButton>
    <ActionButton a="in" i={Plus} label="Zoom in" />
  </div>
  {#if !map}<ActionButton
      a="full"
      i={document.fullscreenElement ? Minimize : Maximize}
      label="Full screen"
      class="group"
    />{/if}
</div>
