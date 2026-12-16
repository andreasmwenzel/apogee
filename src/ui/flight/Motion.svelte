<script lang="ts">
  import type { Flight as Craft, Measurement } from '../../flight/sim.ts'
  import { timeToAngle } from '../../flight/maneuvers.ts'
  import { surfaceMotion } from '../../flight/rotation.ts'
  import { num, time } from '../components/model.ts'
  let { f, m }: { f: Craft; m: Measurement } = $props()
  const horizontal = $derived(m.alt < f.b.H || f.gear ? surfaceMotion(f, m).horizontal : m.horizontal)
  const ap = $derived(
    Number.isFinite(m.ap) && m.horizontal > 0.001 && m.vr > 0 ? timeToAngle(f, Math.PI) : null,
  )
</script>

<div class="motion">
  <span>
    Vertical <b>{num(m.vr, 1)} m/s</b>
  </span>
  <span>
    Horizontal <b>{num(horizontal, 1)} m/s</b>
  </span>
  {#if ap !== null}<span>
      Time to Ap <b>{time(ap)}</b>
    </span>{/if}
</div>
