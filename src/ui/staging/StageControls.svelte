<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { required } from '../../required.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import { LockKeyhole, LockKeyholeOpen, SlidersHorizontal } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import { num } from '../components/model.ts'
  import { stageSequence } from '../../vehicle/staging.ts'
  import { packLabels, nameOf, caution } from './model.ts'
  import Safety from './Safety.svelte'
  import StageToggle from './StageToggle.svelte'
  import type { Snippet } from 'svelte'
  let {
    s,
    children,
    moveStage,
  }: {
    s: AppState
    children: Snippet
    moveStage: MoveStage
  } = $props()
  const f = $derived(required(s.f))
  const sequence = $derived(stageSequence(f))
  const group = $derived(sequence.find((row) => row.length))
  const next = $derived(group?.[0])
  const label = $derived(group?.map(nameOf).join(' + '))
  const nextPacks = $derived(group?.filter((a) => a.kind === 'deploy') ?? [])
</script>

<div class="panel stages">
  <div class="stageTools">
    <StageToggle {s} {sequence} {moveStage} />
    <ActionButton a="staging" i={SlidersHorizontal} size={15} label="Edit staging" />
    <ActionButton
      a="stageLock"
      i={f.stageLocked ? LockKeyhole : LockKeyholeOpen}
      size={15}
      aria-pressed={!!f.stageLocked}
      label={f.stageLocked ? 'Unlock manual staging' : 'Lock manual staging'}
    />
  </div>
  {#if !f.capsule}{@render children()}{/if}
  <div class="stageNext">{label ?? 'Staging complete'}</div>
  {#if group?.some(caution)}<div class="chuteWarning">
      {group.map(caution).filter(Boolean).join(' · ')}
    </div>{/if}
  {#each nextPacks as a}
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
  <ActionButton a="stage" {label} class="primary wide" disabled={s.pause || !next || f.stageLocked}>
    {f.stageLocked ? 'Locked' : 'Stage'} <kbd>SPACE</kbd>
  </ActionButton>
</div>
