<script lang="ts">
  import type { Flight } from '../../flight/sim.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import type { StageAction } from '../../vehicle/staging.ts'
  import { useStageDrag } from '../stage-drag.svelte.ts'
  import { GripVertical, Minus, Plus } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { actionId, maxStageGroups, sequenceKey } from '../../vehicle/staging.ts'
  import { iconFor, nameOf, caution, numberOf } from './model.ts'
  import Safety from './Safety.svelte'
  import StageItem from './StageItem.svelte'
  let {
    sequence,
    f,
    moveStage,
    compact = false,
  }: {
    sequence: StageAction[][]
    f: Flight | null
    moveStage: MoveStage
    compact?: boolean
  } = $props()
  let selected = $state<string | null>(null)
  function select(value: string | null) {
    selected = value
  }
  const grab = useStageDrag(
    () => sequence,
    () => !f,
    (value) => moveStage(value),
  )
  let root: HTMLDivElement
  let reveal: number | null = null
  const key = $derived(sequenceKey(sequence))
  const next = $derived(f ? sequence.findIndex((row) => row.length) : 0)
  $effect(() => {
    void key
    if (reveal == null) return
    root?.querySelector('[data-stage="' + reveal + '"]')?.scrollIntoView({ block: 'nearest' })
    reveal = null
  })
</script>

{#snippet gap(insert: number)}
  {@const label =
    insert === sequence.length
      ? 'Add stage after 00'
      : 'Add stage before ' + numberOf(sequence.length - 1 - insert)}
  <ActionButton
    class="stageGap"
    data-insert={insert}
    i={Plus}
    size={15}
    {label}
    disabled={sequence.length >= maxStageGroups}
    onclick={() => {
      reveal = insert
      moveStage({ sequence: key, insert })
    }}
  />
{/snippet}
<div
  bind:this={root}
  class={compact ? 'stageRail' : 'stageSequence'}
  id={compact ? 'stageRail' : undefined}
  role="group"
  aria-label="Stage sequence"
  onpointerdown={grab}
>
  {#each sequence as group, i}
    {@const number = numberOf(sequence.length - 1 - i)}
    {@const empty = !group.length}
    {@const title = number + ' · ' + (empty ? 'Empty stage' : group.map(nameOf).join(' + '))}
    {@const open = selected === title}
    {@const launch = i === 0 && !f}
    {#snippet handle()}<b
        class="stageNumber"
        data-move={launch || empty ? undefined : ''}
        title={launch ? 'Launch ignition' : empty ? title : 'Drag stage ' + number + ' to reorder'}
      >
        {#if !launch && !empty}<Icon i={GripVertical} size={14} />{/if}
        <span>
          {number}
          {#if i === next}<em>{launch ? 'Launch' : 'Next'}</em>{/if}
        </span>
      </b>{/snippet}
    {#snippet items()}{#each group as a}
        <StageItem {a} {f} {sequence} from={i} {moveStage} />
      {/each}{/snippet}
    {#snippet blank()}<div class="stageBlank">
        <span class={launch ? 'needed' : ''}>{launch ? 'Add ignition' : 'Drop here'}</span>
        {#if !launch}<ActionButton
            i={Minus}
            size={15}
            label={'Remove empty stage ' + number}
            onclick={() => moveStage({ sequence: key, remove: i })}
          />{/if}
      </div>{/snippet}
    <div
      class={compact ? 'stageStep' : 'stageGroup'}
      data-stage={i}
      data-next={i === next || undefined}
      data-empty={empty || undefined}
    >
      {@render gap(i + 1)}
      {#if i === 0 && f}{@render gap(0)}{/if}
      {#if !compact}
        {@render handle()}
        {#if empty}{@render blank()}{:else}<div>{@render items()}</div>{/if}
      {:else}{#if empty}<div class="stageStrip">
            {@render blank()}
            {@render handle()}
          </div>{:else}
          <ActionButton
            class="stageStrip"
            label={title}
            aria-expanded={open}
            onclick={() => select(open ? null : title)}
          >
            <span class="stageActions">
              {#each group as a}
                <span
                  class={'stageAction ' + a.kind + (a.skipped ? ' skipped' : '')}
                  data-move={actionId(a)}
                  title={'Drag to another stage or + · ' + nameOf(a) + (caution(a) ? ' · ' + caution(a) : '')}
                >
                  <Icon i={iconFor(a)} size={16} />
                  <span>{a.part}</span>
                  {#if caution(a)}<strong class="needed" aria-label={caution(a) ?? undefined}>
                      !
                    </strong>{/if}
                  {#if f && a.kind === 'deploy'}<Safety {f} index={a.pack} />{/if}
                </span>
              {/each}
            </span>
            {@render handle()}
          </ActionButton>
          {#if open}<div class="stageDetail">{@render items()}</div>{/if}
        {/if}{/if}
    </div>
  {/each}
</div>
