<script lang="ts">
  import '../kit/tokens.css'
  import { ArrowDown, ArrowUp, Lock, LockOpen, Pause, Play, RotateCcw, ChevronsUp } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Choice from '../kit/Choice.svelte'
  import Range from '../kit/Range.svelte'
  import Mini from '../part-library/Mini.svelte'
  import { defaults, paints, parts } from '../../vehicle/parts.ts'
  import Orbit from './Orbit.svelte'

  const views = ['Flight', 'VAB', 'Systems'] as const
  let view = $state<(typeof views)[number]>('Flight')
  let scale = $state(100)
  let throttle = $state(35)
  let paused = $state(false)
  let locked = $state(true)
  let stage = $state(2)
  let stack = $state.raw([parts.chute[0], parts.separator[0], parts.engine[1]])
  function swap(index: number, target: number) {
    const next = [...stack]
    ;[next[index], next[target]] = [next[target], next[index]]
    stack = next
  }
  let mode = $state('Career')
  let name = $state('Kepler')
  let created = $state('')
</script>

<div class="gallery">
  <div class="tools ap-surface">
    <Choice label="Preview" choices={views} bind:value={view} />
    <div class="scale">
      <Range label="UI scale" min={80} max={160} step={10} bind:value={scale} />
      <ActionButton variant="secondary" i={RotateCcw} label="Reset scale" onclick={() => (scale = 100)} />
    </div>
  </div>

  <section class="ap-surface" style:--ap-scale={scale / 100} aria-label={view + ' controls'}>
    {#if view === 'Flight'}
      <div class="heading">
        <div>
          <small class="state">{paused ? 'Paused' : 'Terra orbit'}</small>
          <h2>Meridian I</h2>
        </div>
        <ActionButton
          variant="secondary"
          i={paused ? Play : Pause}
          label={paused ? 'Resume' : 'Pause'}
          onclick={() => (paused = !paused)}
        >
          <span class="pauseLabel">{paused ? 'Resume' : 'Pause'}</span>
        </ActionButton>
      </div>
      <Orbit />
      <div class="telemetry">
        {#each [['Altitude', '124.8', 'km'], ['Orbital speed', '2,206', 'm/s']] as [label, amount, unit]}
          <div>
            <small>{label}</small>
            <strong>{amount} <span>{unit}</span></strong>
          </div>
        {/each}
      </div>
      <div class="controls">
        <div>
          <Range label="Throttle" bind:value={throttle} disabled={paused} />
          <div class="row">
            <ActionButton variant="secondary" onclick={() => (throttle = 0)} disabled={paused}>
              Cut
            </ActionButton>
            <ActionButton variant="secondary" onclick={() => (throttle = 100)} disabled={paused}>
              Full
            </ActionButton>
          </div>
        </div>
        <div class="staging">
          <div class="status" role="status">{stage ? 'Stage ' + stage : 'Stages complete'}</div>
          <div class="row">
            <ActionButton
              variant="secondary"
              i={locked ? Lock : LockOpen}
              label={locked ? 'Unlock staging' : 'Lock staging'}
              aria-pressed={locked}
              disabled={paused || !stage}
              onclick={() => (locked = !locked)}
            />
            {#if stage}
              <ActionButton
                variant="stage"
                i={ChevronsUp}
                disabled={paused || locked}
                onclick={() => {
                  stage--
                  locked = true
                }}
              >
                {locked ? 'Locked' : 'Stage'}
              </ActionButton>
            {:else}
              <ActionButton variant="secondary" onclick={() => (stage = 2)}>Reset</ActionButton>
            {/if}
          </div>
        </div>
      </div>
    {:else if view === 'VAB'}
      <div class="heading">
        <div>
          <small>Vehicle assembly</small>
          <h2>Staging order</h2>
        </div>
      </div>
      {#each stack as part, index (part.id)}
        <div class="part" style:--trim-color={paints[defaults.paint]}>
          <Mini {part} />
          <div class="partName">
            <small>Stage {index}</small>
            <b>{part.name}</b>
          </div>
          <div class="row">
            <ActionButton
              variant="secondary"
              i={ArrowUp}
              label={'Move ' + part.name + ' up'}
              disabled={index === 0}
              onclick={() => swap(index, index - 1)}
            />
            <ActionButton
              variant="secondary"
              i={ArrowDown}
              label={'Move ' + part.name + ' down'}
              disabled={index === stack.length - 1}
              onclick={() => swap(index, index + 1)}
            />
          </div>
        </div>
      {/each}
    {:else}
      <form
        onsubmit={(e) => {
          e.preventDefault()
          created = name.trim() + ' · ' + mode
        }}
      >
        <small>New solar system</small>
        <label>Name<input maxlength="40" bind:value={name} required /></label>
        <Choice label="Game mode" choices={['Career', 'Sandbox']} bind:value={mode} />
        <ActionButton variant="primary" type="submit" disabled={!name.trim()}>
          Create solar system
        </ActionButton>
        <div role="status">
          {created ? created + ' created in preview' : 'Preview only · No data is saved'}
        </div>
      </form>
    {/if}
  </section>
</div>

<style>
  .gallery {
    color-scheme: dark;
    display: grid;
    gap: 12px;
    min-width: 0;
  }
  .tools {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
    gap: 1rem;
    align-items: center;
    background: var(--ap-panel);
    border-radius: 1rem;
    padding: 16px;
  }
  .scale,
  .part,
  .heading,
  .row {
    display: flex;
    align-items: center;
    gap: var(--ap-gap);
    flex-wrap: wrap;
  }
  .scale {
    flex-wrap: nowrap;
  }
  .scale > :global(.range) {
    flex: 1;
  }
  section {
    border-radius: 1rem;
    background: var(--ap-panel);
    box-shadow: inset 0 0 0 1px var(--ap-line);
    overflow: hidden;
  }
  .heading,
  .part,
  .telemetry,
  form,
  .controls {
    padding: clamp(14px, 1em, 24px);
  }
  .heading {
    justify-content: space-between;
  }
  h2 {
    font-size: 1.32em;
    line-height: 1.2;
    margin: 0.16em 0 0;
    letter-spacing: -0.02em;
  }
  small {
    color: var(--ap-muted);
    font-weight: 550;
    font-size: max(13px, 0.87em);
    display: block;
  }
  .state {
    color: var(--ap-ready);
    display: flex;
    gap: 0.45em;
    align-items: center;
  }
  .state::before {
    content: '';
    border-radius: 50%;
    width: 0.54em;
    height: 0.54em;
    background: currentColor;
  }
  .telemetry,
  .controls {
    display: grid;
    gap: var(--ap-gap);
    grid-template-columns: 1fr 1fr;
    align-items: end;
  }
  .telemetry {
    background: var(--ap-space);
  }
  strong {
    display: block;
    font: 1.24em var(--ap-mono);
    white-space: nowrap;
  }
  strong span {
    font: 0.68em var(--ap-font);
    color: var(--ap-muted);
  }
  .controls {
    gap: 1.15em;
  }
  .controls > div {
    min-width: 0;
  }
  .row > :global(button:not([aria-label])) {
    flex: 1 1 auto;
  }
  .status {
    font-weight: 600;
    margin-bottom: var(--ap-gap);
  }
  .part {
    border-top: 1px solid var(--ap-line);
  }
  .partName {
    flex: 1 1 6em;
  }
  .part .row {
    margin-left: auto;
  }
  .part :global(svg[viewBox='0 0 44 48']) {
    width: 2.5em;
    height: auto;
  }
  form,
  form label {
    display: grid;
    gap: var(--ap-gap);
  }
  form input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    background: var(--ap-space);
    font: inherit;
    padding: 0.7em;
    min-height: var(--ap-target);
    border-radius: var(--ap-radius);
    border: 1px solid var(--ap-line);
    color: inherit;
  }
  form [role='status'] {
    color: var(--ap-muted);
  }
  @container (width < 32em) {
    .controls {
      grid-template-columns: minmax(0, 1fr);
    }
    .staging {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ap-gap);
      justify-content: space-between;
      border-top: 1px solid var(--ap-line);
      padding-top: var(--ap-gap);
    }
    .status {
      margin: 0;
    }
  }
  @container (width < 17.5em) {
    .telemetry {
      grid-template-columns: 1fr;
    }
    .pauseLabel,
    .staging :global([data-variant='stage'] svg) {
      display: none;
    }
    .heading,
    .controls,
    .telemetry,
    .part {
      padding: 16px;
    }
    .heading :global(button),
    .staging :global(button) {
      padding-inline: 0.48em;
    }
    .heading h2 {
      font-size: 1.15em;
    }
    .staging .row {
      flex: 1 1 100%;
    }
  }
</style>
