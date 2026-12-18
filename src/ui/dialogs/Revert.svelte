<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
  let { launch, segment }: { launch: boolean; segment: boolean } = $props()
</script>

<p>
  The clock, all ships and research will return to the selected point. Your draft and blueprints stay as they
  are.
</p>
{#if launch}<ActionButton a="restoreLaunch" class="primary wide">Revert to launch</ActionButton>{/if}
{#if segment}<ActionButton a="restoreSegment" class="soft wide">Revert to segment start</ActionButton>{/if}
<ActionButton a="close" class="soft wide">Cancel</ActionButton>
