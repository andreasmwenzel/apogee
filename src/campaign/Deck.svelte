<script lang="ts">
  import type { AppState } from '../app/profile.ts'
  import type { DeckState, Dispatch, Log } from './types.ts'
  import { parachute } from '../vehicle/assembly.ts'
  import { complete as assembled } from '../vehicle/parts.ts'
  import {
    ArrowRight,
    ArrowUpRight,
    RotateCcw,
    Volume2,
    VolumeX,
    Users,
    Trophy,
    X,
    Orbit,
    Package,
    Boxes,
    Check,
    Medal,
    Maximize,
  } from 'lucide'
  import { cargo, contract } from './contracts.ts'
  import Icon from '../ui/components/Icon.svelte'
  import { brief, chapters, medal, reserve, routes } from './record.ts'
  import Emblem from './Emblem.svelte'
  import Board from './Board.svelte'
  let {
    state,
    log,
    s,
    dispatch,
  }: {
    state: DeckState
    log: Log
    s: AppState
    dispatch: Dispatch
  } = $props()
  const { index, report, previous, book } = $derived(state)
  const job = $derived(contract(index, state.mode, log[index].clears, s.config))
  const { level, leg, title, task } = $derived(brief(index, s.name, job.shift))
  const fleet = $derived(s.fleet)
  const best = $derived(log[index].best)
  const percent = $derived(Math.round(reserve(log, index) * (leg === 1 ? 20 : 15)))
  const win = $derived(report?.success)
  const complete = $derived(routes.map((_, i) => log.slice(3 * i, 3 * i + 3).every((e) => e.best)))
  const choose = (i: number) => dispatch('pick', i)
  const standings = $derived(
    [...fleet.scores]
      .filter(([name, points]) => name !== fleet.callsign && points[index])
      .sort((a, b) => b[1][index] - a[1][index]),
  )
</script>

<div class={'deck ' + (report ? 'after' : '')} data-result={report ? (win ? 'success' : 'failure') : null}>
  <div class="deckTop">
    <div class="wordmark">
      <img src={document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href} alt="" />
      APOGEE
    </div>
    <div class="deckTools">
      {#if !report}<button class="cargo" onclick={() => dispatch('manifest')} aria-label="Cargo manifest">
          <Icon i={Package} size={18} />
          <span>{state.mode ? cargo[state.mode] : 'Cargo'}</span>
        </button>{/if}
      <button
        onclick={() => dispatch('room')}
        aria-label="Multiplayer"
        class="deckPilots"
        title="Multiplayer"
      >
        <Icon i={Users} size={17} />
        <span>
          {fleet.status === 'online'
            ? fleet.count + ' online'
            : fleet.status === 'connecting'
              ? 'Connecting'
              : 'Offline'}
        </span>
      </button>
      <button onclick={() => dispatch('book')} title="Flight records" aria-label="Flight records">
        <Icon i={Trophy} />
      </button>
      <button onclick={() => dispatch('sound')} title="Toggle sound" aria-label="Toggle sound">
        <Icon i={s.sound ? Volume2 : VolumeX} />
      </button>
      {#if document.fullscreenEnabled}<button
          onclick={() => dispatch('full')}
          title="Full screen"
          aria-label="Full screen"
        >
          <Icon i={Maximize} />
        </button>{/if}
    </div>
  </div>
  {#key index + '-' + (report ? 'report' : 'brief')}<div class="deckCenter">
      {#if report}<div class="debrief">
          <div class="deckLabel">
            {routes[level]} &nbsp; / &nbsp; {chapters[leg]} &nbsp; / &nbsp; Attempt {log[index].attempts}
          </div>
          <h1>{report.headline}</h1>
          <p>{report.detail}</p>
          <div class="readback">
            {#each report.stats as [k, v]}
              <div>
                <small>{k}</small>
                <strong>{v}</strong>
              </div>
            {/each}
          </div>
          {#if win}<div class="award">
              <Icon i={Medal} />
              {medal(report.score)} · {report.score}/100{' '}
              <span>
                {previous
                  ? report.score > previous
                    ? 'New best · +' + (report.score - previous)
                    : 'Best · ' + best
                  : 'First clear'}
              </span>
            </div>{/if}
          {#if win && leg < 2}<p class="bonus">
              +{Math.round(best * (leg === 0 ? 0.2 : 0.15))}%{' '}
              {leg === 0 ? 'thruster fuel for docking' : 'fuel for landing'} on this route
            </p>{/if}
          {#if win && leg === 2}<p class="bonus">
              Deploy the crew to collect a sample and fly it home to Terra.
            </p>{/if}
          {#if win && leg === 2 && complete[level]}<p class="bonus">
              {routes[level]} complete ·{' '}
              {log.slice(index - 2, index + 1).reduce((sum, r) => sum + r.best, 0)} / 300
            </p>{/if}
          <div class="deckActions">
            <button class="flyNow" onclick={() => dispatch(win ? 'next' : 'play')}>
              {win ? (index === 8 ? 'Flight records' : 'Next mission') : 'Try again'}
              <Icon i={win ? ArrowRight : RotateCcw} />
            </button>
            {#if win}<button class="ghostAction" onclick={() => dispatch('play')}>
                Retry <Icon i={RotateCcw} size={16} />
              </button>{/if}
            <button class="ghostAction" onclick={() => choose(index)}> Missions </button>
          </div>
          {#if win}<button class="continueOrbit" onclick={() => dispatch('continue')}>
              <Icon i={Orbit} />
              {['Continue in orbit', 'Board Meridian', 'Deploy surface crew'][leg]}{' '}
              <Icon i={ArrowUpRight} size={15} />
            </button>{/if}
          {#if !win && leg === 0}<button class="continueOrbit" onclick={() => dispatch('build')}>
              <Icon i={Boxes} />
              Edit vehicle
            </button>{/if}
        </div>{:else}
        <div class="deckLabel intro">
          <i></i> Expedition {String(level + 1).padStart(2, '0')} &nbsp; / &nbsp; {routes[level]}
        </div>
        <h1>{title}</h1>
        <p>{task}</p>
        {#if leg === 2 && assembled(s.config) && !parachute(s.config)}<div class="bonus">
            Fit a parachute in Assembly to bring samples home.
          </div>{/if}
        {#if job.mode > 0}<div class="bonus">
            {cargo[job.mode]} · {job.target}
          </div>{/if}
        {#if percent > 0}<div class="bonus">
            +{percent}% {leg === 1 ? 'thruster fuel from ascent' : 'fuel from docking'}
          </div>{/if}
        {#if standings.length > 0}<div class="bonus">
            Room leader · {standings[0][0]} · {standings[0][1][index]}/100
          </div>{/if}
        <div class="deckActions">
          <button class="flyNow" data-play="" onclick={() => dispatch('play')}>
            {assembled(s.config) ? ['Fly ascent', 'Begin docking', 'Fly descent'][leg] : 'Build vehicle'}{' '}
            <Icon i={ArrowRight} size={21} />
          </button>
          <button class="ghostAction" onclick={() => dispatch('sandbox')}>
            <Icon i={Orbit} size={20} />
            Free flight
          </button>
        </div>
      {/if}
    </div>{/key}
  <div class="flightStrip">
    <div class="routeSelector">
      <div class="routeTabs">
        {#each routes as name, i}
          <button
            aria-pressed={i === level}
            onclick={() =>
              choose(
                i * 3 +
                  Math.max(
                    0,
                    log.slice(i * 3, i * 3 + 3).findIndex((r) => !r.best),
                  ),
              )}
          >
            {name}
            {#if complete[i]}<Icon i={Check} size={15} />{/if}
          </button>
        {/each}
      </div>
      <button class="vehicleChoice" onclick={() => dispatch('build')}>
        <Icon i={Boxes} size={16} /> <span>{s.name}</span>
        <Icon i={ArrowUpRight} size={14} />
      </button>
    </div>
    <div class="chapterTabs">
      {#each chapters as name, i}
        {@const n = level * 3 + i}
        {@const score = log[n].best}
        <button data-chapter={i} aria-pressed={i === leg} onclick={() => choose(n)}>
          <Emblem leg={i} />
          <div>
            <small>
              0{i + 1} &nbsp; / &nbsp;{' '}
              {brief(n, s.name, contract(n, state.mode, log[n].clears, s.config).shift).site}
            </small>
            <strong>{name}</strong>
          </div>
          {#if score > 0}<span class="personal">
              <Icon i={Medal} size={16} />
              {score}
            </span>{:else}<Icon i={ArrowUpRight} size={17} />{/if}
        </button>
      {/each}
    </div>
  </div>
  {#if state.manifest}<div
      class="bookScrim"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) dispatch('manifest')
      }}
    >
      <div class="logbook manifest" role="dialog" aria-label="Choose cargo">
        <div class="deckTop">
          <h2>Cargo manifest</h2>
          <button onclick={() => dispatch('manifest')} aria-label="Close manifest">
            <Icon i={X} />
          </button>
        </div>
        <p>
          Carry one payload through the expedition. Extra mass reduces fuel margins. Each new objective earns
          10 science for Career research.
        </p>
        <div class="deckLabel">
          {routes[level]} · {s.name}
        </div>
        <p>
          Pod fuel modifier {job.trim >= 0 ? '+' : ''}
          {Math.round(job.trim * 100)}% for docking and descent
        </p>
        {#each cargo as label, mode}
          <button class="load" aria-pressed={mode === state.mode} onclick={() => dispatch('load', mode)}>
            <strong>
              {label} · {['Crew only', '350 kg', '900 kg'][mode]}
            </strong>
            {#if !mode}<small>Maximum fuel margin · Standard objectives</small>{/if}
            {#if !!mode}{#each chapters as chapter, i}
                {@const n = level * 3 + i}
                <small class={i === leg ? 'activeLeg' : ''}>
                  {log[n].contracts & (1 << mode) ? '✓ ' : ''}
                  {chapter} · {contract(n, mode, 0, s.config).target}
                </small>
              {/each}{/if}
          </button>
        {/each}
        <p>Each clear changes the next approach. Retrying a miss keeps the same conditions.</p>
      </div>
    </div>{/if}
  {#if book}<div
      class="bookScrim"
      role="presentation"
      onclick={(e) => {
        if (e.target === e.currentTarget) dispatch('book')
      }}
    >
      <Board {fleet} {log} {choose} close={() => dispatch('book')} />
    </div>{/if}
</div>
