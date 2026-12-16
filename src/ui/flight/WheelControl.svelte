<script lang="ts">
  import type { Flight as Craft } from '../../flight/sim.ts'
  import { RotateCcw } from 'lucide'
  import { wheelSystem } from '../../flight/wheels.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { num } from '../components/model.ts'
  let { f, paused }: { f: Craft; paused: boolean } = $props()
  const active = $derived(f.wheels !== false)
  const { torque, roll, battery } = $derived(wheelSystem(f.hull ?? f.config, f.capsule ? 0 : f.stages.length))
  const charge = $derived(f.wheelCharge ?? 1)
  const level = $derived(Math.ceil(charge * 1000) / 10)
</script>

<ActionButton
  a="wheels"
  class="wide wheelControl"
  aria-pressed={active}
  disabled={paused}
  label={`Reaction wheels · ${torque / 1000} kN·m pitch/yaw · ${num(roll / 1000, 1)} kN·m roll · ${num(charge * battery)} / ${battery} EC`}
>
  <Icon i={RotateCcw} size={14} />
  <span>Wheels {active ? 'on' : 'off'}</span>
  <b class={level < 15 ? 'low' : ''}>{level}% EC</b>
</ActionButton>
