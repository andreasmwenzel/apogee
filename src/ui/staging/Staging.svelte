<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import { num } from '../components/model.ts'
  import { parts } from '../../vehicle/parts.ts'
  import { problem } from '../../vehicle/assembly.ts'
  import { stageHardware, stageSequence } from '../../vehicle/staging.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import Hardware from './Hardware.svelte'
  import StageRows from './StageRows.svelte'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const preflight = $derived(!s.f)
  const stats = $derived(preflight ? draftPerformance(s.config, s.bodies[s.site]) : null)
  const plan = $derived(s.f || (stats && { stages: stats.stack, ...stageHardware(s.config) }))
  const sequence = $derived(plan ? stageSequence(plan, preflight) : [])
</script>

<div class="stageMeta">
  <span>{s.name}</span>
  {#if preflight}{#if stats}<strong class={stats.ratio <= 1 ? 'needed' : ''}>
        TWR {num(stats.ratio, 2)}
      </strong>{/if}{:else}{'Flight paused'}{/if}
</div>
{#if sequence.length > 0}
  <p>
    Drag an action or use Move to choose its stage. Drop on + to split it out. Drag numbers to reorder. Space
    skips empty stages.
  </p>
  {#if preflight && !sequence[0].length}<p class="needed">
      Move a booster or main engine ignition back to Launch.
    </p>{/if}
  <StageRows {sequence} f={s.f} {moveStage} />
  {#if !s.career}<p>Orbit assist stages engines automatically.</p>{/if}
{:else}<p>{!plan ? problem(s.config) : 'No staging actions left.'}</p>{/if}
{#if plan && !plan.parachute}<p class="needed">No parachute fitted</p>{/if}
{#if plan?.chutes?.length === 1 && parts.chute[plan.chutes[0].index].drogue}<p class="needed">
    A drogue slows descent. Fit a main or radial parachutes for landing.
  </p>{/if}
{#if plan?.parachute && !plan.podSeparator && !s.f?.capsule}<p class="needed">
    The parachute will carry the attached stage. Fit a separator under the pod to release it.
  </p>{/if}
{#if preflight}<Hardware {s} />{/if}
<ActionButton a="close" class="primary wide">Done</ActionButton>
