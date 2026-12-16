<script lang="ts">
  import type { StageMove } from '../../vehicle/staging.ts'
  import { actionId, rearrange, sequenceKey } from '../../vehicle/staging.ts'
  import { nameOf, type ActionProps, numberOf } from './model.ts'
  let { a, f, sequence, from, moveStage }: ActionProps = $props()
  const choices = $derived.by(() => {
    const source = { from, id: actionId(a), sequence: sequenceKey(sequence) }
    const choices: { label: string; value: StageMove }[] = []
    function option(to: number, join: boolean, label: string) {
      const value = { ...source, to, join }
      if (rearrange(sequence, value, !f)) choices.push({ value, label })
    }
    option(from + 1, false, 'New stage after this one')
    option(from, false, 'New stage before this one')
    sequence.forEach((group, to) => {
      if (to === from) return
      const name = !f && to === 0 ? 'Launch' : group.map(nameOf).join(' + ') || 'Empty'
      option(to, true, numberOf(sequence.length - 1 - to) + ' · ' + name)
    })
    return choices
  })
</script>

{#if choices.length}
  <select
    class="stageMove"
    aria-label={'Move ' + nameOf(a)}
    title={'Move ' + nameOf(a) + ' to another stage'}
    onchange={(e) => {
      const choice = choices[e.currentTarget.selectedIndex - 1]
      e.currentTarget.selectedIndex = 0
      if (choice) moveStage(choice.value)
    }}
  >
    <option disabled selected> Move </option>
    {#each choices as { label }}
      <option>{label}</option>
    {/each}
  </select>
{/if}
