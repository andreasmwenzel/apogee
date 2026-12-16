import type { AppState } from '../app/profile.ts'
import type { Rehearsal } from '../vehicle/rehearsal.ts'
import { nameOf } from './staging.tsx'
import { stageSequence, stageHardware } from '../vehicle/staging.ts'
import { flightModes } from '../flight/coach.ts'
import { Check, Save, Play, TriangleAlert, Wrench, FolderOpen } from 'lucide'
import { B, Icon, dist, num, time } from './components.tsx'
import { parachutes, spine, partOf } from '../vehicle/assembly.ts'
import { complete } from '../vehicle/parts.ts'
import { orbitTarget } from '../flight/sim.ts'
import { performanceAt } from '../flight/propulsion.ts'

function Options({
  name,
  values,
  current,
}: {
  name: string
  values: [string | number, string][]
  current: string | number | null
}) {
  return (
    <div class="choices">
      {values.map(([id, label]) => (
        <B a={name + '-' + id} aria-pressed={current === id}>
          {label}
        </B>
      ))}
    </div>
  )
}
function Trace({ run }: { run: Rehearsal }) {
  const max = Math.max(1, run.target, ...run.samples)
  const points = run.samples
    .map((alt, i) => [(i * 400) / Math.max(1, run.samples.length - 1), 90 - (80 * alt) / max].join(','))
    .join(' ')
  return (
    <svg viewBox="0 0 400 100" role="img" aria-label="Altitude over time, with a dashed target altitude">
      <defs>
        <linearGradient id="trace" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="#77d4ff" stop-opacity=".35" />
          <stop offset="1" stop-color="#4699ff" stop-opacity=".02" />
        </linearGradient>
      </defs>
      {[10, 30, 50, 70, 90].map((y) => (
        <path d={'M0 ' + y + 'h400'} stroke="#b4e2ff21" />
      ))}
      <path d={'M0 ' + (90 - (80 * run.target) / max) + 'h400'} stroke="#ffac5c" stroke-dasharray="5 5" />
      <polygon points={'0,90 ' + points + ' 400,90'} fill="url(#trace)" />
      <polyline points={points} stroke="#94e4ff" fill="none" stroke-width="2" />
    </svg>
  )
}
export function FlightPlan({ s }: { s: AppState }) {
  if (!complete(s.config))
    return (
      <>
        <h3>Saved designs</h3>
        {!s.blueprints.length && <p>No saved designs</p>}
        <div class="files">
          {s.blueprints.map((v, i) => (
            <B a={'recall-' + i} i={FolderOpen}>
              {v.name}
            </B>
          ))}
        </div>
        <B class="soft wide" a="toWorkshop" i={Wrench}>
          Assembly
        </B>
      </>
    )
  const c = s.config,
    b = s.bodies[s.site],
    p = performanceAt(c, b),
    pack = parachutes(c)
      .map((m) => (m.copies > 1 ? m.copies + '× ' : '') + partOf(m).name)
      .join(' + '),
    sequence = stageSequence({ stages: p.stack, ...stageHardware(c) }, true),
    run = s.trial
  const base = orbitTarget(b),
    vertical = s.career && s.lab.level < 3 && s.site === 2
  return (
    <>
      <div class="blueprint">
        <span>{s.name}</span>
        <span>{b.name} departure</span>
      </div>
      <div class="planGrid">
        <section>
          <h3>01 &nbsp; Propulsion</h3>
          <div class="equipment">
            {spine(c)
              .map((n) => partOf(n).name)
              .join(' / ')}
          </div>
          <small class={!pack ? 'needed' : ''}>
            {pack
              ? spine(c)[0].separator == null
                ? pack + ' · Full stack attached'
                : pack + ' · Stage to deploy'
              : 'No parachute fitted'}
          </small>
          <p>Main stack propellant</p>
          <Options name="fill" values={[50, 75, 100].map((n) => [n, n + '%'])} current={c.fill ?? 100} />
          {p.stack[0].airStart !== undefined && (
            <>
              <p>Core ignition</p>
              <Options
                name="ignite"
                values={[
                  [0, 'At liftoff'],
                  [1, 'At separation'],
                ]}
                current={c.airStart && (c.earlyCore || p.stack[1].split) ? null : Number(!!c.airStart)}
              />
              {c.airStart && (c.earlyCore || p.stack[1].split) && (
                <small>
                  Custom ignition · {c.earlyCore ? 'Before separation' : 'Separate step after release'}
                </small>
              )}
            </>
          )}
          <div class="planStats">
            <span>
              Lift TWR<b class={p.ratio <= 1 ? 'bad' : ''}>{num(p.ratio, 2)}</b>
            </span>
            <span>
              Mass<b>{num(p.mass / 1000, 1)} t</b>
            </span>
            <span>
              Vacuum Δv<b>{num(p.dv)} m/s</b>
            </span>
          </div>
          <h3>02 &nbsp; Ascent</h3>
          {vertical ? (
            <p>Atmosphere · {dist(b.H)}</p>
          ) : (
            <>
              <p>Target apoapsis</p>
              <Options
                name="height"
                values={[1, 1.5, 2].map((n) => [n, dist(n * base)])}
                current={c.target ?? 1}
              />
            </>
          )}
          <p>Flight control</p>
          <Options name="pilot" values={Object.entries(flightModes)} current={s.pilot} />
          <small>
            {
              {
                manual: 'Direct control · No flight cues',
                coach: 'Manual control with Terra ascent cues',
                assist: 'Automatic steering, throttle and staging',
              }[s.pilot]
            }
          </small>
          <B a="rehearse" class="soft wide" i={Play}>
            {vertical ? 'Vertical test' : 'Rehearse ascent'}
          </B>
        </section>
        <section>
          <h3>03 &nbsp; {run ? 'Rehearsal' : 'Manual staging'}</h3>
          {run?.warning && (
            <p class="caution">
              <Icon i={TriangleAlert} />
              {run.warning}
            </p>
          )}
          {run && 'samples' in run && run.samples.length > 0 ? (
            <>
              <Trace run={run} />
              <div class="runLegend">
                <span>Altitude</span>
                <span>
                  {vertical ? 'Atmosphere' : 'Target'} {dist(run.target)}
                </span>
              </div>
              <ol>
                {run.steps.map((step) => (
                  <li>
                    <time>{time(step.t).slice(3)}</time>
                    {step.name}
                    <b>{dist(step.alt)}</b>
                  </li>
                ))}
              </ol>
              <div class="planStats">
                <span>
                  Peak q<b>{num(run.peakQ / 1000, 1)} kPa</b>
                </span>
                <span>
                  {vertical ? 'Apogee' : 'Pe'}
                  <b>
                    {vertical
                      ? dist(run.ap ?? 0)
                      : run.pe == null || run.pe < 0
                        ? 'Suborbital'
                        : dist(run.pe)}
                  </b>
                </span>
                <span>
                  Δv left<b>{num(run.steps.at(-1)?.dv ?? 0)} m/s</b>
                </span>
              </div>
              <small>
                {vertical
                  ? 'Full thrust · Vertical flight · Separation at burnout'
                  : 'Simulation with orbit assist. Actual times depend on your inputs.'}
              </small>
            </>
          ) : (
            <>
              <ol>
                {sequence.map((group, i) => (
                  <li>
                    <time>{String(sequence.length - i - 1).padStart(2, '0')}</time>
                    {group.length ? group.map(nameOf).join(' + ') : 'Empty · skipped'}
                  </li>
                ))}
              </ol>
              <small>
                {vertical
                  ? 'Vertical test estimates peak altitude and burn times without launching.'
                  : 'Rehearse to check staging, coast time and the propellant left for maneuvers. The test uses a separate vehicle.'}
              </small>
            </>
          )}
          {p.ratio <= 1 && !run && (
            <p class="caution">TWR must exceed 1. Lighten the stack or ignite more engines at liftoff.</p>
          )}
          <h3>Saved designs</h3>
          <div class="files">
            {s.blueprints.map((v, i) => (
              <B a={'recall-' + i} i={FolderOpen}>
                {v.name}
                <small>{num(performanceAt(v.config, b).mass / 1000, 1)} t</small>
              </B>
            ))}
          </div>
          <B class="soft wide" a="storeDesign" i={Save}>
            Save a copy
          </B>
        </section>
      </div>
      <div class="planActions">
        <B a="toWorkshop" i={Wrench}>
          Assembly
        </B>
        <B a="acceptPlan" class="primary" i={Check}>
          To launchpad
        </B>
      </div>
    </>
  )
}
