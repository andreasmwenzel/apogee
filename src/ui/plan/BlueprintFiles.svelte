<script lang="ts">
  import { readBlueprint, writeBlueprint } from '../../vehicle/blueprint.ts'
  import type { Design } from '../../vehicle/parts.ts'
  import { Download, Upload } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    importDesign,
    name,
    config,
  }: { importDesign: (name: string, config: Design) => string; name: string; config?: Design } = $props()
  let picker: HTMLInputElement
  let message = $state('')
  async function load() {
    const file = picker.files?.[0]
    if (!file) return
    picker.value = ''
    if (file.size > 256 * 1024) {
      message = 'Choose a blueprint under 256 KB.'
      return
    }
    try {
      const blueprint = readBlueprint(await file.text())
      if (!picker?.closest('dialog[open]')) return
      message =
        importDesign(blueprint.name, blueprint.config) || 'Imported. Select the design below to load it.'
    } catch {
      message = 'Cannot read this blueprint. Check the format and part attachments.'
    }
  }
  function download() {
    if (!config) return
    try {
      const link = document.createElement('a')
      link.download = 'Apogee.json'
      link.href = URL.createObjectURL(new Blob([writeBlueprint(name, config)], { type: 'application/json' }))
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      message = ''
    } catch {
      message = 'Check this design’s separators and connections before exporting.'
    }
  }
</script>

<input hidden bind:this={picker} type="file" accept=".json" onchange={load} />
<div>
  <ActionButton class="soft" i={Upload} onclick={() => picker.click()}>Import</ActionButton>
  {#if config}<ActionButton class="soft" i={Download} onclick={download}>Export</ActionButton>{/if}
</div>
{#if message}<p role="status">{message}</p>{/if}

<style>
  div {
    display: flex;
    gap: 0.45em;
    margin-bottom: 0.5em;
  }
  div :global(button) {
    flex: 1;
  }
</style>
