<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { missions, savedFlight } from '../../progress/program.ts'
  import { available } from '../../vehicle/parts.ts'
  import Research from '../research/Research.svelte'
  import ActionButton from '../components/ActionButton.svelte'
  import { time } from '../components/model.ts'
  let {
    s,
    count,
    checkpoint,
    status,
  }: { status?: string; s: AppState; count: number; checkpoint: ReturnType<typeof savedFlight> } = $props()
  const flight = $derived(checkpoint?.checkpoint.flight)
</script>

{#if s.system}
  <p>{s.system.name} · {s.career ? 'Career' : 'Sandbox'}</p>
{:else}
  <div class="choices">
    <ActionButton a="career" class={s.career ? 'on' : ''} disabled={!!s.f}>Career</ActionButton>
    <ActionButton a="sandbox" class={s.career ? '' : 'on'} disabled={!!s.f}>Sandbox</ActionButton>
  </div>
{/if}
{#if s.career}
  <div id="research"><Research {s} /></div>
{:else}
  <p>Sandbox · All {available().length} parts available · {s.science} science</p>
  <div class="objectives">
    {#each missions as [title, description, reward], i}
      {@const done = s.medals.includes(i)}
      <div class:done>
        <b>{done ? '✓' : i + 1}</b><span><strong>{title}</strong><small>{description}</small></span><b>
          +{reward}
        </b>
      </div>
    {/each}
  </div>
{/if}
<ActionButton a="tracking" label="Fleet · F · Switch ships with [ and ]" class="soft wide">
  Tracking station · {count} flights
</ActionButton>
{#if status}
  <h3>System save</h3>
  <p>{status}</p>
  <div class="choices">
    <ActionButton a="syncSystem">{s.system ? 'Sync now' : 'Save system'}</ActionButton>
    <ActionButton a="exportSystem">Export copy</ActionButton>
  </div>
{/if}
<h3>Flight checkpoint</h3>
<p>
  {#if flight && checkpoint}{checkpoint.name} · {s.bodies[flight.body].name} · T+ {time(flight.t)}{:else}No
    checkpoint yet. Save during flight or at touchdown.{/if}
</p>
<div class="choices">
  <ActionButton a="saveFlight" label="Save flight" disabled={!s.f || !!s.f.end}>
    {flight ? 'Overwrite save' : 'Save flight'}
  </ActionButton>
  <ActionButton a="loadFlight" disabled={!flight}>Load flight</ActionButton>
</div>
<ActionButton a="close" class="primary wide">Back</ActionButton>
