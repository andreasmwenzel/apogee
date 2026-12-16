<script lang="ts">
  import { ArrowUp, ArrowDown } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { parts } from '../../vehicle/parts.ts'
  import { actionId } from '../../vehicle/staging.ts'
  import { iconFor, nameOf, caution, type ActionProps } from './model.ts'
  import Safety from './Safety.svelte'
  import MoveAction from './MoveAction.svelte'
  let { a, f, sequence, from, moveStage }: ActionProps = $props()
</script>

<div class={'stageItem ' + a.kind} data-move={actionId(a)} title={'Drag action · ' + nameOf(a)}>
  <Icon i={iconFor(a)} size={16} />
  <span>
    {nameOf(a)}
    {#if caution(a)}<small class="needed">{caution(a)}</small>{/if}
    {#if a.kind === 'drop'}<small>
        {a.separator || 'Built-in joint'}
      </small>{:else}{#if a.kind === 'deploy'}{#if f}<Safety {f} index={a.pack} detail />{:else}<small>
            {parts.chute[a.pack].maxQ / 1000} kPa limit · {parts.chute[a.pack].area} m² per canopy
          </small>{/if}{/if}{/if}
  </span>
  <MoveAction {a} {f} {sequence} {from} {moveStage} />
  {#if a.timing != null}
    <ActionButton
      a={'earlier-' + a.index}
      i={ArrowDown}
      size={16}
      disabled={a.timing === a.min}
      label={'Move earlier · ' + nameOf(a)}
    />
    <ActionButton
      a={'later-' + a.index}
      i={ArrowUp}
      size={16}
      disabled={a.timing === (a.max ?? 3)}
      label={'Move later · ' + nameOf(a)}
    />
  {/if}
</div>
