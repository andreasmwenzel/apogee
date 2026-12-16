<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { Thermometer, Gauge } from 'lucide'
  import Icon from '../components/Icon.svelte'
  import { num } from '../components/model.ts'
  let { f }: { f: Flight } = $props()
</script>

<div class={'thermal ' + (f.load > 0.9 || f.temperature > (f.capsule ? 1500 : 800) ? 'warning' : '')}>
  <span title="Skin temperature">
    <Icon i={Thermometer} size={15} />
    {num(f.temperature)} K
  </span>
  <span title="Structural load">
    <Icon i={Gauge} size={15} />
    {num(f.load * 100)}% load
  </span>
</div>
