<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import type { EditNode } from '../../app/controllers.ts'
  import { Minus, Plus } from 'lucide'
  import { maxComponent } from '../../flight/maneuvers.ts'
  import { clamp } from '../../flight/orbital-math.ts'
  import ActionButton from '../components/ActionButton.svelte'
  let {
    axis,
    label,
    node,
    edit,
  }: {
    axis: 'prograde' | 'normal' | 'radial'
    label: string
    node: NonNullable<Flight['node']>
    edit: EditNode
  } = $props()
  let draft = $state<string | null>(null)
  function setDraft(value: string | null) {
    draft = value
  }
  const adjust = (delta: number) => edit(axis, +(node[axis] + delta).toFixed(3))
</script>

<div class={'burnAxis ' + axis}>
  <label for={'dv-' + axis}>{label}</label>
  <ActionButton
    i={Minus}
    size={15}
    label={'Decrease ' + axis + ' by 10 m/s'}
    onclick={() => adjust(-10)}
    disabled={node.armed}
  />
  <input
    type="number"
    step="any"
    min={-maxComponent}
    max={maxComponent}
    id={'dv-' + axis}
    value={draft ?? +node[axis].toFixed(3)}
    disabled={node.armed}
    onfocus={(e) => e.currentTarget.select()}
    oninput={(e) => {
      const input = e.currentTarget
      setDraft(input.value)
      if (!input.validity.badInput) {
        const value = clamp(Number(input.value), -maxComponent, maxComponent)
        if (!input.validity.valid) setDraft(String(value))
        edit(axis, value)
      }
    }}
    onblur={() => setDraft(null)}
    onkeydown={(e) => {
      if (e.key === 'Enter') e.currentTarget.blur()
    }}
  />
  <ActionButton
    i={Plus}
    size={15}
    label={'Increase ' + axis + ' by 10 m/s'}
    onclick={() => adjust(10)}
    disabled={node.armed}
  />
</div>
