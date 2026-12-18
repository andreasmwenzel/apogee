<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { Check, Lock, Mountain } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { dist } from '../components/model.ts'
  import { paintTier, paintNames, partsAtTier } from '../../vehicle/catalog.ts'
  import { autoExecuteTier, ranks, projects, research } from '../../progress/career.ts'
  import { untrack } from 'svelte'
  let { s, crew = false }: { s: Pick<AppState, 'lab' | 'system' | 'f'>; crew?: boolean } = $props()
  const { lab } = $derived(s)
  const next = $derived(research(lab))
  let level = $state(untrack(() => lab.level))
  function setLevel(value: typeof level) {
    level = value
  }
  let field = $state(false)
  function setField(value: typeof field) {
    field = value
  }
  const terra = $derived(
    projects.filter((p) => ['relaySite', 'grove', 'basalt', 'quartz', 'uplink'].includes(p.id)),
  )
  const goals = $derived(field ? terra : projects.filter((p) => p.level === level && !terra.includes(p)))
  const parts = $derived(partsAtTier(level))
</script>

<div class="researchLab">
  <div class="labHead">
    <span>
      <small>
        Career · {lab.level} / {ranks.length}
      </small>
      <strong>{ranks[lab.level - 1].name}</strong>
    </span>
    <span>
      <small>Best altitude</small>
      <strong>{dist(lab.best)}</strong>
    </span>
    <span>
      <small>Science</small>
      <strong>{lab.balance}</strong>
    </span>
  </div>
  <div class="labTrack">
    {#each ranks as r, i (r.name)}
      <button
        type="button"
        aria-pressed={!field && level === i + 1}
        class={i < lab.level ? 'known' : ''}
        onclick={() => {
          setLevel(i + 1)
          setField(false)
        }}
      >
        <Icon i={i < lab.level ? Check : Lock} size={13} />
        {String(i + 1).padStart(2, '0')}
      </button>
    {/each}
    <button aria-pressed={field} onclick={() => setField(true)}>
      <Icon i={Mountain} size={16} /> Terra
    </button>
  </div>
  <div class="labSection">
    <h3>{field ? 'Terra fieldwork' : ranks[level - 1].name}</h3>
    <small>
      {goals.filter((p) => lab.earned.includes(p.id)).length} / {goals.length} complete
    </small>
  </div>
  <div class="objectives">
    {#each goals as p}
      <div class={lab.earned.includes(p.id) ? 'done' : ''}>
        <b>{lab.earned.includes(p.id) ? '✓' : '◇'}</b>
        <span>
          <strong>{p.name}</strong>
          <small>{p.description}</small>
        </span>
        <b>+{p.points}</b>
      </div>
    {/each}
  </div>
  {#if !field}<div class="labParts">
      <b>
        {level <= lab.level ? 'Available' : 'Unlocks'} · {parts.length}
      </b>{' '}
      {parts.map((p) => p.name).join(' · ')}
      {#if level === autoExecuteTier}<div>Flight computer · Auto-execute maneuver nodes</div>{/if}
      <div>
        Rocket trim · {paintNames
          .filter((_, i) => paintTier(i, s.system?.primaryColor) === level)
          .join(' · ')}
      </div>
    </div>{/if}
  {#if field && !s.f && !crew}<ActionButton a="fieldTrip" i={Mountain} class="soft wide">
      Explore Terra
    </ActionButton>{/if}
  {#if next}<div class="labNext">
      <span>
        <small>Next · {next.cost} science</small>
        <strong>{next.name}</strong>
        <small>
          {lab.earned.includes(next.gate.id)
            ? next.parts.map((p) => p.name).join(' · ')
            : 'Requires ' + next.gate.name + ' · ' + next.gate.description}
        </small>
      </span>
      <ActionButton a="unlock" disabled={!next.ready} class="primary">
        {next.ready ? 'Research' : Math.min(lab.balance, next.cost) + ' / ' + next.cost}
      </ActionButton>
    </div>{/if}
</div>
