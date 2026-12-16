<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import { Flag, Globe2 } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { canReturn, canLand, canDeployGear } from '../../flight/expedition.ts'
  let { f, director }: { f: Flight; director: boolean } = $props()
</script>

{#if canDeployGear(f)}<ActionButton a="gear" i={Flag} class="soft wide">
    {f.gear ? 'Retract gear' : 'Deploy gear'}
  </ActionButton>{/if}
{#if director && canLand(f)}<ActionButton a="land" i={Flag} class="primary wide">
    Land on {f.b.name}
  </ActionButton>{/if}
{#if director && canReturn(f)}<ActionButton a="return" class="soft wide" i={Globe2}>
    {f.b.id === 2 ? 'Deorbit' : 'Return to Terra'}
  </ActionButton>{/if}
