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
import { Icon } from '../ui/components.tsx'
import { brief, chapters, medal, reserve, routes } from './record.ts'

function Emblem({ leg }: { leg: number }) {
  return (
    <svg
      class="emblem"
      fill="none"
      viewBox="0 0 92 76"
      stroke="currentColor"
      stroke-width="1.4"
      aria-hidden="true"
    >
      {leg === 0 ? (
        <>
          <path d="M8 67Q36 43 84 57 M14 71Q38 52 74 59" opacity=".5" />
          <path d="M21 62Q27 23 71 11" stroke-dasharray="2 4" />
          <g transform="rotate(37 50 35)">
            <path fill="currentColor" d="M46 40V22Q46 16 50 9Q54 16 54 22V40L59 45V51L53 48H47L41 51V45Z" />
            <path d="M48 51L50 66 52 51" stroke-width="2" />
          </g>
          <path d="M13 32h9m-4.5-4.5v9M68 33h6m-3-3v6" />
        </>
      ) : leg === 1 ? (
        <>
          <circle cx="46" cy="38" r="29" stroke-dasharray="2 5" />
          <circle cx="46" cy="38" r="14" />
          <circle cx="46" cy="38" r="7" />
          <path d="M46 5V28M46 48v23M10 38h26M56 38h26M26 19l10 9M56 48l10 9M26 57l10-9M56 28l10-9" />
        </>
      ) : (
        <>
          <path d="M5 60L20 53 32 61 60 61 75 49 87 54M33 68h28" />
          <path
            d="M46 3v14m-6-6 6 6 6-6M35 38H57L54 26H38Z M32 39H60V44H32Z M36 44L26 55M56 44L66 55 M21 55h10M61 55h10M43 44L39 50H53L49 44 M46 53V58"
            stroke-width="2"
          />
          <path d="M15 15L29 32M77 15L63 32" stroke-dasharray="3 4" />
        </>
      )}
    </svg>
  )
}

function Board({
  fleet,
  log,
  choose,
  close,
}: {
  fleet: AppState['fleet']
  log: Log
  choose: (index: number) => void
  close: () => void
}) {
  const flights = [...fleet.scores]
    .map(([name, scores]) => ({ name, scores, total: scores.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total)
  return (
    <div class="logbook" role="dialog" aria-label="Flight records">
      <div class="deckTop">
        <h2>Flight records</h2>
        <button onClick={close} aria-label="Back to missions">
          <Icon i={X} />
        </button>
      </div>
      {routes.map((route, i) => (
        <div class="bookRoute">
          <div class="deckLabel">
            {route}
            {log[i * 3 + 2].returned ? ' · Sample returned' : ''}
          </div>
          {chapters.map((chapter, j) => {
            const index = i * 3 + j,
              entry = log[index]
            return (
              <button onClick={() => choose(index)}>
                <span>{chapter}</span>
                <span>{entry.attempts ? entry.attempts + ' flown' : 'Unflown'}</span>
                <strong>{entry.best ? medal(entry.best) + ' · ' + entry.best : '—'}</strong>
                <Icon i={ArrowUpRight} size={15} />
              </button>
            )
          })}
        </div>
      ))}
      <div class="deckLabel">Room standings</div>
      {flights.length > 0 ? (
        flights.map(({ name, total }, i) => (
          <div class="standing">
            <span>
              {i + 1} &nbsp; {name}
              {name === fleet.callsign ? ' · You' : ''}
            </span>
            <strong>{total} / 900</strong>
          </div>
        ))
      ) : (
        <p>
          {fleet.status === 'online'
            ? 'Finish a mission to post the first score in this room.'
            : 'Connect to a server to compare flights with friends.'}
        </p>
      )}
      <small>
        Room standings count your best scores during this connection. Your personal records stay on this
        device.
      </small>
    </div>
  )
}

export function Deck({
  state,
  log,
  s,
  dispatch,
}: {
  state: DeckState
  log: Log
  s: AppState
  dispatch: Dispatch
}) {
  const { index, report, previous, book } = state
  const job = contract(index, state.mode, log[index].clears, s.config)
  const { level, leg, title, task } = brief(index, s.name, job.shift)
  const fleet = s.fleet
  const best = log[index].best
  const percent = Math.round(reserve(log, index) * (leg === 1 ? 20 : 15))
  const win = report?.success
  const complete = routes.map((_, i) => log.slice(3 * i, 3 * i + 3).every((e) => e.best))
  const choose = (i: number) => dispatch('pick', i)
  const standings = [...fleet.scores]
    .filter(([name, points]) => name !== fleet.callsign && points[index])
    .sort((a, b) => b[1][index] - a[1][index])
  return (
    <div
      class={'deck ' + (report ? 'after' : '')}
      data-result={report ? (win ? 'success' : 'failure') : null}
    >
      <div class="deckTop">
        <div class="wordmark">
          <img src={document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href} alt="" />
          APOGEE
        </div>
        <div class="deckTools">
          {!report && (
            <button class="cargo" onClick={() => dispatch('manifest')} aria-label="Cargo manifest">
              <Icon i={Package} size={18} />
              <span>{state.mode ? cargo[state.mode] : 'Cargo'}</span>
            </button>
          )}
          <button
            onClick={() => dispatch('room')}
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
          <button onClick={() => dispatch('book')} title="Flight records" aria-label="Flight records">
            <Icon i={Trophy} />
          </button>
          <button onClick={() => dispatch('sound')} title="Toggle sound" aria-label="Toggle sound">
            <Icon i={s.sound ? Volume2 : VolumeX} />
          </button>
          {document.fullscreenEnabled && (
            <button onClick={() => dispatch('full')} title="Full screen" aria-label="Full screen">
              <Icon i={Maximize} />
            </button>
          )}
        </div>
      </div>
      <div class="deckCenter" key={index + '-' + (report ? 'report' : 'brief')}>
        {report ? (
          <div class="debrief">
            <div class="deckLabel">
              {routes[level]} &nbsp; / &nbsp; {chapters[leg]} &nbsp; / &nbsp; Attempt {log[index].attempts}
            </div>
            <h1>{report.headline}</h1>
            <p>{report.detail}</p>
            <div class="readback">
              {report.stats.map(([k, v]) => (
                <div>
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            {win && (
              <div class="award">
                <Icon i={Medal} />
                {medal(report.score)} · {report.score}/100{' '}
                <span>
                  {previous
                    ? report.score > previous
                      ? 'New best · +' + (report.score - previous)
                      : 'Best · ' + best
                    : 'First clear'}
                </span>
              </div>
            )}
            {win && leg < 2 && (
              <p class="bonus">
                +{Math.round(best * (leg === 0 ? 0.2 : 0.15))}%{' '}
                {leg === 0 ? 'thruster fuel for docking' : 'fuel for landing'} on this route
              </p>
            )}
            {win && leg === 2 && (
              <p class="bonus">Deploy the crew to collect a sample and fly it home to Terra.</p>
            )}
            {win && leg === 2 && complete[level] && (
              <p class="bonus">
                {routes[level]} complete ·{' '}
                {log.slice(index - 2, index + 1).reduce((sum, r) => sum + r.best, 0)} / 300
              </p>
            )}
            <div class="deckActions">
              <button class="flyNow" onClick={() => dispatch(win ? 'next' : 'play')}>
                {win ? (index === 8 ? 'Flight records' : 'Next mission') : 'Try again'}
                <Icon i={win ? ArrowRight : RotateCcw} />
              </button>
              {win && (
                <button class="ghostAction" onClick={() => dispatch('play')}>
                  Retry <Icon i={RotateCcw} size={16} />
                </button>
              )}
              <button class="ghostAction" onClick={() => choose(index)}>
                Missions
              </button>
            </div>
            {win && (
              <button class="continueOrbit" onClick={() => dispatch('continue')}>
                <Icon i={Orbit} />
                {['Continue in orbit', 'Board Meridian', 'Deploy surface crew'][leg]}{' '}
                <Icon i={ArrowUpRight} size={15} />
              </button>
            )}
            {!win && leg === 0 && (
              <button class="continueOrbit" onClick={() => dispatch('build')}>
                <Icon i={Boxes} />
                Edit vehicle
              </button>
            )}
          </div>
        ) : (
          <>
            <div class="deckLabel intro">
              <i /> Expedition {String(level + 1).padStart(2, '0')} &nbsp; / &nbsp; {routes[level]}
            </div>
            <h1>{title}</h1>
            <p>{task}</p>
            {leg === 2 && assembled(s.config) && !parachute(s.config) && (
              <div class="bonus">Fit a parachute in Assembly to bring samples home.</div>
            )}
            {job.mode > 0 && (
              <div class="bonus">
                {cargo[job.mode]} · {job.target}
              </div>
            )}
            {percent > 0 && (
              <div class="bonus">
                +{percent}% {leg === 1 ? 'thruster fuel from ascent' : 'fuel from docking'}
              </div>
            )}
            {standings.length > 0 && (
              <div class="bonus">
                Room leader · {standings[0][0]} · {standings[0][1][index]}/100
              </div>
            )}
            <div class="deckActions">
              <button class="flyNow" data-play="" onClick={() => dispatch('play')}>
                {assembled(s.config) ? ['Fly ascent', 'Begin docking', 'Fly descent'][leg] : 'Build vehicle'}{' '}
                <Icon i={ArrowRight} size={21} />
              </button>
              <button class="ghostAction" onClick={() => dispatch('sandbox')}>
                <Icon i={Orbit} size={20} />
                Free flight
              </button>
            </div>
          </>
        )}
      </div>
      <div class="flightStrip">
        <div class="routeSelector">
          <div class="routeTabs">
            {routes.map((name, i) => (
              <button
                aria-pressed={i === level}
                onClick={() =>
                  choose(
                    i * 3 +
                      Math.max(
                        0,
                        log.slice(i * 3, i * 3 + 3).findIndex((r) => !r.best),
                      ),
                  )
                }
              >
                {name}
                {complete[i] && <Icon i={Check} size={15} />}
              </button>
            ))}
          </div>
          <button class="vehicleChoice" onClick={() => dispatch('build')}>
            <Icon i={Boxes} size={16} /> <span>{s.name}</span> <Icon i={ArrowUpRight} size={14} />
          </button>
        </div>
        <div class="chapterTabs">
          {chapters.map((name, i) => {
            const n = level * 3 + i,
              score = log[n].best
            return (
              <button data-chapter={i} aria-pressed={i === leg} onClick={() => choose(n)}>
                <Emblem leg={i} />
                <div>
                  <small>
                    0{i + 1} &nbsp; / &nbsp;{' '}
                    {brief(n, s.name, contract(n, state.mode, log[n].clears, s.config).shift).site}
                  </small>
                  <strong>{name}</strong>
                </div>
                {score > 0 ? (
                  <span class="personal">
                    <Icon i={Medal} size={16} />
                    {score}
                  </span>
                ) : (
                  <Icon i={ArrowUpRight} size={17} />
                )}
              </button>
            )
          })}
        </div>
      </div>
      {state.manifest && (
        <div
          class="bookScrim"
          onClick={(e) => {
            if (e.target === e.currentTarget) dispatch('manifest')
          }}
        >
          <div class="logbook manifest" role="dialog" aria-label="Choose cargo">
            <div class="deckTop">
              <h2>Cargo manifest</h2>
              <button onClick={() => dispatch('manifest')} aria-label="Close manifest">
                <Icon i={X} />
              </button>
            </div>
            <p>
              Carry one payload through the expedition. Extra mass reduces fuel margins. Each new objective
              earns 10 science for Career research.
            </p>
            <div class="deckLabel">
              {routes[level]} · {s.name}
            </div>
            <p>
              Pod fuel modifier {job.trim >= 0 ? '+' : ''}
              {Math.round(job.trim * 100)}% for docking and descent
            </p>
            {cargo.map((label, mode) => (
              <button class="load" aria-pressed={mode === state.mode} onClick={() => dispatch('load', mode)}>
                <strong>
                  {label} · {['Crew only', '350 kg', '900 kg'][mode]}
                </strong>
                {!mode && <small>Maximum fuel margin · Standard objectives</small>}
                {!!mode &&
                  chapters.map((chapter, i) => {
                    const n = level * 3 + i
                    return (
                      <small class={i === leg ? 'activeLeg' : ''}>
                        {log[n].contracts & (1 << mode) ? '✓ ' : ''}
                        {chapter} · {contract(n, mode, 0, s.config).target}
                      </small>
                    )
                  })}
              </button>
            ))}
            <p>Each clear changes the next approach. Retrying a miss keeps the same conditions.</p>
          </div>
        </div>
      )}
      {book && (
        <div
          class="bookScrim"
          onClick={(e) => {
            if (e.target === e.currentTarget) dispatch('book')
          }}
        >
          <Board fleet={fleet} log={log} choose={choose} close={() => dispatch('book')} />
        </div>
      )}
    </div>
  )
}
