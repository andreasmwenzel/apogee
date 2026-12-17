<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import type { draftPerformance } from '../../flight/propulsion.ts'
  import { problem } from '../../vehicle/assembly.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import { LockKeyhole, LockKeyholeOpen, SlidersHorizontal } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { num } from '../components/model.ts'
  import { stageHardware, stageSequence } from '../../vehicle/staging.ts'
  import { packLabels, nameOf, caution, launchWarning } from './model.ts'
  import Safety from './Safety.svelte'
  import StageToggle from './StageToggle.svelte'
  import type { Snippet } from 'svelte'
  let {
    s,
    children,
    draft,
    moveStage,
  }: {
    s: AppState
    children: Snippet
    draft?: ReturnType<typeof draftPerformance>
    moveStage: MoveStage
  } = $props()
  const f = $derived(s.f)
  const plan = $derived(f ?? (draft && { stages: draft.stack, ...stageHardware(s.config) }))
  const sequence = $derived(plan ? stageSequence(plan, !f) : [])
  const group = $derived(f ? sequence.find((row) => row.length) : sequence[0])
  const warning = $derived(f ? null : draft ? launchWarning(draft) : problem(s.config))
  const next = $derived(group?.[0])
  const label = $derived(group?.map(nameOf).join(' + '))
  const nextPacks = $derived(group?.filter((a) => a.kind === 'deploy') ?? [])
</script>

<div class="panel stages">
  <div class="stageTools">
    <StageToggle {s} {sequence} {moveStage} />
    <ActionButton a="staging" i={SlidersHorizontal} size={15} label="Edit staging" />
    {#if f}<ActionButton
        a="stageLock"
        i={f.stageLocked ? LockKeyhole : LockKeyholeOpen}
        size={15}
        aria-pressed={!!f.stageLocked}
        label={f.stageLocked ? 'Unlock manual staging' : 'Lock manual staging'}
      />{/if}
  </div>
  {#if !f?.capsule}{@render children()}{/if}
  <div class="stageNext">{warning ?? label ?? 'Staging complete'}</div>
  {#if group?.some(caution)}<div class="chuteWarning">
      {group.map(caution).filter(Boolean).join(' · ')}
    </div>{/if}
  {#if f}{#each nextPacks as a}
      <div class="chuteState">
        {nextPacks.length > 1 ? packLabels[a.pack] + ' · ' : ''}
        <Safety {f} index={a.pack} detail={nextPacks.length === 1} />
      </div>
    {/each}
    {#if f.capsule && !f.chuteDeployed}<div class="chuteState">
        Shield {num((100 * (f.shield ?? 0)) / 48)}%
      </div>{/if}
    {#each f.chutes.filter((p) => p.deployed) as p}
      <div class={p.torn ? 'chuteWarning' : 'chuteState'}>
        {packLabels[p.index]} ·{' '}
        {p.torn ? 'Torn' : p.open ? num(p.open * 100) + '%' : 'Waiting for airflow'}
      </div>
    {/each}
  {/if}
  <ActionButton
    a="stage"
    label={warning ?? label}
    class="primary wide"
    disabled={s.pause || !next || !!warning || f?.stageLocked}
  >
    {f?.stageLocked ? 'Locked' : 'Stage'} <kbd>SPACE</kbd>
  </ActionButton>
</div>
