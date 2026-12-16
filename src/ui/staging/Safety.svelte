<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { deploymentSafety } from '../../flight/parachute.ts'
  let { f, index, detail = false }: { f: Flight; index: number; detail?: boolean } = $props()
  const { state, reason } = $derived(deploymentSafety(f, index))
</script>

<small class={'deployment ' + state} title={reason}>
  {state}
  {detail ? ' · ' + reason : ''}
</small>
