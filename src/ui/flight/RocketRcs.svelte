<script lang="ts">
  import type { Flight as Craft } from '../../flight/sim.ts'
  import { translationPad } from '../../app/held-controls.ts'
  import { rcsSupply } from '../../flight/rcs.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import { num } from '../components/model.ts'
  let { f, paused }: { f: Craft; paused: boolean } = $props()
  const { fuel, capacity } = $derived(rcsSupply(f.stages))
</script>

{#if capacity && !f.docked && !f.capsule}
  <div class="rocketRcs">
    {#if f.rcs}<div class="translatePad">
        {#each translationPad as [a, key, name, icon]}
          <ActionButton {a} label={'Translate ' + name + ' · ' + key} disabled={paused}>
            {icon}
            <kbd>{key}</kbd>
          </ActionButton>
        {/each}
      </div>{/if}
    <ActionButton
      a="rcs"
      class="rcsSwitch"
      aria-pressed={!!f.rcs}
      disabled={!fuel || paused}
      label={'Toggle RCS · R · ' + num(fuel, 1) + ' kg remaining'}
    >
      RCS {f.rcs ? 'ON' : 'OFF'} <b>{Math.ceil((fuel * 1000) / capacity) / 10}%</b>
    </ActionButton>
  </div>
{/if}
