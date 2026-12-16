import type { AppState } from '../app/profile.ts'
import type { Body } from '../world/system.ts'
import type { MoveStage } from '../app/controllers.ts'
import type { Part, Side, StackNode } from '../vehicle/parts.ts'
import { isSlot } from '../vehicle/parts.ts'
import { useMemo } from 'preact/hooks'
import { rehearse } from '../vehicle/rehearsal.ts'
import { Progress } from './research.tsx'
import {
  surfaceHost,
  separatorOf,
  parachute,
  spine,
  partOf,
  hardware,
  problem,
  quickPoint,
  place,
} from '../vehicle/assembly.ts'
import { canopyIcon, StageToggle } from './staging.tsx'
import { Footprints, Mountain, Plus, Copy, Unlink, SlidersHorizontal } from 'lucide'
import { flightModes } from '../flight/coach.ts'
import {
  Wrench,
  ClipboardList,
  Check,
  ChevronUp,
  ChevronDown,
  Pencil,
  Gauge,
  Layers,
  Weight,
  Flame,
  MapPin,
  Rocket,
  RotateCcw,
  Orbit,
  Box,
  Satellite,
  Triangle,
  Cylinder,
  GripVertical,
  Undo2,
  Redo2,
  X,
  MoveUp,
  Search,
  RadioTower,
  Camera,
  Battery,
  Sun,
  Package,
  Radio,
  Lightbulb,
  Grid3x3,
  HardDrive,
} from 'lucide'
import { Conditions } from './light.tsx'
import { orbitTarget } from '../flight/sim.ts'
import { B, Icon, Row, num, Zoom, dist } from './components.tsx'
import { globe } from '../render/worlds.ts'
import { parts, groups, paintNames, paints, available, complete, crewed } from '../vehicle/parts.ts'
import { tier } from '../progress/program.ts'
import { performanceAt } from '../flight/session.ts'
import { StageList } from './flight.tsx'

const symbols = {
  chute: canopyIcon,
  separator: Unlink,
  pod: Box,
  tank: Cylinder,
  engine: Flame,
  boost: Rocket,
  fins: Triangle,
  upper: Orbit,
  utility: Satellite,
}
const attachments = {
  rcs: Flame,
  wheel: RotateCcw,
  rod: RadioTower,
  lens: Camera,
  solar: Sun,
  bay: Package,
  dish: Radio,
  lamp: Lightbulb,
  box: Battery,
  grid: Grid3x3,
}
const images = new Map<number, string>()
export function planetImage(b: Body) {
  if (!images.has(b.id)) images.set(b.id, globe(b, 128).toDataURL())
  return images.get(b.id)
}
function Vehicle({
  s,
  stats,
  build = false,
}: {
  s: AppState
  stats: ReturnType<typeof performanceAt> | null
  build?: boolean
}) {
  return (
    <>
      <div class="title">
        <h1>{s.name}</h1>
        <B a="name" i={Pencil} label="Rename vehicle" />
      </div>
      {!stats ? (
        <div class="status draftStatus">
          <i />
          {problem(s.config)}
        </div>
      ) : (
        <>
          <div class={'status ' + (stats.ratio <= 1 ? 'bad' : '')}>
            <i />
            {stats.ratio > 1
              ? 'Ready for launch'
              : !stats.thrust
                ? 'Add ignition to Launch'
                : 'Insufficient thrust'}
          </div>
          {!build && !parachute(s.config) && <small class="needed">No parachute fitted</small>}
          <section>
            <Row i={Weight} label="Total mass">
              {num(stats.mass / 1000, 1)} <small>t</small>
            </Row>
            <Row i={Flame} label="Thrust">
              {num(stats.thrust / 1000)} <small>kN</small>
            </Row>
            <Row i={Gauge} label="Delta-v">
              {num(stats.dv)} <small>m/s</small>
            </Row>
            {build ? (
              <Row i={MoveUp} label="Liftoff TWR">
                {num(stats.ratio, 2)}
              </Row>
            ) : (
              <Row i={Layers} label="Stages">
                {stats.stack.length}
              </Row>
            )}
          </section>
        </>
      )}
    </>
  )
}
export function Pad({ s, moveStage }: { s: AppState; moveStage: MoveStage }) {
  const b = s.bodies[s.site],
    stats = complete(s.config) ? performanceAt(s.config, b) : null,
    canExit = stats && crewed(s.config)
  return (
    <>
      <Conditions s={s} />
      {!s.count && !s.conditions && <StageToggle s={s} moveStage={moveStage} stats={stats} />}
      {!s.count && !s.conditions && s.hangarFlights?.length > 0 && (
        <section class="padFleet panel">
          <B a="tracking" i={Satellite}>
            Fleet · {s.hangarFlights.length}
            <kbd>F</kbd>
          </B>
          {s.hangarFlights.slice(0, 3).map(({ id, name, mode, checkpoint }) => {
            const body = s.bodies[checkpoint.flight.body]
            return (
              <B key={id} a={'take-' + id} label={'Fly ' + name}>
                <img alt="" src={planetImage(body)} />
                <span>
                  {name}
                  <small>
                    {body.name} ·{' '}
                    {
                      {
                        coast: 'In orbit',
                        transit: 'In transit',
                        ballistic: 'Coasting',
                        surface: 'Landed',
                        docked: 'Docked',
                        suspended: 'Paused',
                        impact: 'Impact course',
                        lost: 'Lost',
                        recovered: 'Recovered',
                        retired: 'Retired',
                      }[mode]
                    }
                  </small>
                </span>
              </B>
            )
          })}
        </section>
      )}

      {!s.count && (
        <B a="flightPlan" class="openPlan group" i={ClipboardList}>
          Flight plan
        </B>
      )}
      <div class={'panel vehicle ' + (s.details ? 'expanded' : '')}>
        <div class="designation">
          <i /> {s.career ? 'Career' : 'Sandbox'} / Vehicle
        </div>
        <Vehicle s={s} stats={stats} />
        <B a="build" i={Wrench} label="Edit vehicle" class="soft wide" disabled={!!s.count}>
          Edit vehicle
        </B>
        <B a="details" i={s.details ? ChevronUp : ChevronDown} label="Toggle specifications" class="toggle" />
      </div>
      {!s.count && !s.details && (
        <div class={'padCareer' + (s.career ? '' : ' free')}>
          {s.career && <Progress s={s} />}
          {s.site === 2 && (
            <B a="fieldTrip" i={canExit ? Footprints : Mountain} class="fieldLink">
              {canExit ? 'EVA on Terra' : 'Explore Terra'}
            </B>
          )}
        </div>
      )}
      {!s.count && !s.career && (
        <B a="flightPlan" class="objective" label="Flight plan">
          <Icon i={Orbit} size={23} />
          <span>
            <small>{Object.entries(flightModes).find(([key]) => key === s.pilot)?.[1]}</small>
            {s.pilot === 'manual'
              ? b.H
                ? 'Atmosphere · ' + dist(b.H)
                : 'Gravity · ' + num(b.gravity, 2) + ' m/s²'
              : b.name + ' orbit · ' + dist(orbitTarget(b, s.config))}
          </span>
        </B>
      )}
      <div class="dock">
        <B a="map" label="Choose launch site" class="location">
          <img src={planetImage(b)} alt="" />
          <span>
            <strong>
              {b.name}
              <Icon i={ChevronDown} size={16} />
            </strong>
            <small>
              <Icon i={MapPin} size={14} />
              {b.id === 2 ? 'Meridian Spaceport' : b.name + ' Outpost'}
            </small>
          </span>
        </B>
        {!stats ? (
          <B a="build" i={Wrench} class="primary launch">
            Assembly
          </B>
        ) : s.count ? (
          <B a="cancel" class="soft launch">
            Cancel launch
          </B>
        ) : (
          <B
            a="launch"
            label="Launch"
            i={Rocket}
            size={24}
            class="primary launch"
            disabled={stats.ratio <= 1}
          >
            Launch <kbd>SPACE</kbd>
          </B>
        )}
        <Zoom s={s} />
      </div>
      {s.count > 0 && (
        <div class="counter" key={Math.ceil(s.count / 60)}>
          {Math.ceil(s.count / 60)}
        </div>
      )}
    </>
  )
}
function Mini({ part }: { part: Part }) {
  const i = part.index,
    key = part.slot + i
  const metallic = 'url(#metal' + key + ')',
    dark = '#253247',
    orange = '#ff743f'
  return (
    <svg width="43" height="46" viewBox="0 0 44 48" aria-hidden="true">
      <defs>
        <linearGradient id={'metal' + key}>
          <stop stop-color="#63738e" />
          <stop offset=".52" stop-color="#fbfaf1" />
          <stop offset="1" stop-color="#9aaabe" />
        </linearGradient>
      </defs>
      {part.slot === 'chute' ? (
        <g stroke="#ffe2be" stroke-width="1.2">
          <path d="M3 23Q5 3 22 3T41 23Z" fill={part.radial ? '#3589e6' : part.drogue ? '#ffc048' : orange} />
          <path d="M14 23Q15 5 22 3Q29 5 30 23Z" fill="#fff2d9" />
          <path d="M3 23L20 40L14 23M30 23L24 40L41 23" fill="none" />
          <rect x="17" y="38" width="10" height="7" rx="2" fill={metallic} />
        </g>
      ) : part.slot === 'separator' ? (
        <g transform={part.radial ? 'rotate(90 22 24)' : ''}>
          <rect x="3" y="14" width="38" height="20" rx="4" fill={metallic} />
          <path d="M3 19H41V29H3Z" fill={dark} />
          {[6, 16, 26].map((x) => (
            <path d={'M' + x + ' 28l5-8h6l-5 8Z'} fill={i === 2 ? '#7ef0d1' : '#ffc354'} />
          ))}
        </g>
      ) : part.slot === 'pod' ? (
        <g transform={'translate(0 ' + (13 - part.length * 10) + ')'}>
          <path
            d={i === 1 || i === 3 || i === 6 ? 'M8 36V20Q8 4 22 4T36 20V36Z' : 'M7 36L17 7H27L37 36Z'}
            fill={metallic}
          />
          <path d="M12 19H32L34 25H10Z" fill={dark} />
          <path d="M7 35H37V39H7Z" fill={orange} />
        </g>
      ) : part.slot === 'engine' ? (
        <>
          <rect x="9" y="7" width="26" height="11" fill={metallic} />
          <path d="M11 15H33V20H11Z" fill={orange} />
          {Array.from({ length: Math.min(3, part.bells) }, (_, j) => (
            <g transform={part.bells > 1 ? 'translate(' + j * 11 + ' 9) scale(.5 .75)' : ''}>
              <path d="M16 19H28L36 40H8Z" fill={metallic} />
              <path d="M9 36H35L36 40H8Z" fill="#566377" />
            </g>
          ))}
        </>
      ) : ['tank', 'upper'].includes(part.slot) ? (
        <g transform={'translate(0 ' + (i % 3) * 2 + ')'}>
          <rect x="10" y="5" width="24" height="36" rx="4" fill={metallic} />
          <path d="M10 9H34V14H10Z" fill={orange} />
          <path d="M10 33H34V38H10Z" fill={dark} />
          {part.slot === 'upper' && <path d="M18 38H26L30 45H14Z" fill="#718198" />}
        </g>
      ) : part.slot === 'fins' && i ? (
        <>
          <path d={'M9 6L' + (28 + part.width * 6) + ' 32V40H9Z'} fill={metallic} />
          <path d="M9 5L15 12V40H9Z" fill={orange} />
        </>
      ) : part.slot === 'boost' && i ? (
        <>
          {[5, 24].map((x) => (
            <g transform={'translate(' + x + ' 3)'}>
              <path d="M0 14L7 1L14 14V38H0Z" fill={metallic} />
              <path d="M0 14L7 1L14 14Z M0 30H14V35H0Z" fill={orange} />
            </g>
          ))}
        </>
      ) : (
        <g transform="translate(9 11)" stroke="#d7eeff">
          <Icon i={part.slot === 'utility' ? attachments[part.shape] || HardDrive : X} size={26} />
        </g>
      )}
    </svg>
  )
}
function Stand({ s }: { s: AppState }) {
  const { bodies, site, config, past } = s
  const last = past.findLast((entry) => entry.config !== config)?.config
  const test = useMemo(() => rehearse(bodies, site, config, true), [bodies, site, config])
  const previous = useMemo(
    () => last && complete(last) && rehearse(bodies, site, last, true),
    [bodies, site, last],
  )
  if (!test.ap) return null
  const change = previous && previous.ap != null ? test.ap - previous.ap : 0
  return (
    <B class="testStand" a="flightPlan" label="Vertical test · Open flight plan">
      <span>
        <small>Vertical test</small>
        <strong>{dist(test.ap)}</strong>
      </span>
      {Number.isFinite(change) && Math.abs(change) > 1 ? (
        <span>
          <small>Change</small>
          <b class={change > 0 ? 'gain' : ''}>
            {change > 0 ? '+' : ''}
            {dist(change)}
          </b>
        </span>
      ) : (
        <span>
          <small>Core burn</small>
          <b>{num(test.steps[1].t, 1)} s</b>
        </span>
      )}
    </B>
  )
}
function JointRow({ target, i, j }: { target: StackNode | Side; i: number; j?: number }) {
  if (target.separator == null) return null
  const name = separatorOf(target)?.name ?? 'Built-in joint'
  return (
    <div class="branch">
      <B a="category-separator" i={Unlink}>
        {j != null ? target.copies + '× ' : ''}
        {name}
      </B>
      <B a={'unfit-' + i + (j == null ? '' : '-' + j)} i={X} size={14} label={'Remove ' + name} />
    </div>
  )
}
const all = available()
export function Assembly({ s, moveStage }: { s: AppState; moveStage: MoveStage }) {
  const stats = complete(s.config) ? performanceAt(s.config, s.bodies[s.site]) : null
  const nodes = spine(s.config),
    fitted = hardware(s.config)
  const partCount = nodes.reduce(
    (sum, n) =>
      sum +
      1 +
      Number(n.separator != null && n.separator >= 0) +
      n.sides.reduce(
        (count, m) =>
          count + m.copies * ((m.engine == null ? 1 : 2) + Number(m.separator != null && m.separator >= 0)),
        0,
      ),
    0,
  )
  let mountIndex = 0
  const list = s.search
    ? all.filter((p) => (p.name + ' ' + groups[p.slot]).toLowerCase().includes(s.search.toLowerCase()))
    : [...parts[s.category]]
  if (s.career) list.sort((a, b) => a.tier - b.tier)
  return (
    <>
      <div class="panel library">
        <div class="title">
          <h2>
            Parts{' '}
            <small>
              {s.career ? available(tier(s)).length + '/' : ''}
              {all.length}
            </small>
          </h2>
          <B a="defaults" label="Clear vehicle" i={RotateCcw} />
        </div>
        <label class="search">
          <Icon i={Search} size={15} />
          <input
            type="search"
            value={s.search}
            id="search"
            aria-label="Find a part"
            placeholder="Find a part"
          />
        </label>
        <div class="shelf">
          <div class="categories">
            {Object.entries(groups).map(([k, title]) => (
              <B
                a={'category-' + k}
                class={!s.search && s.category === k ? 'active' : ''}
                i={isSlot(k) ? symbols[k] : undefined}
                label={title}
              >
                {title}
              </B>
            ))}
          </div>
          <div class="inventory" key={s.category}>
            {list.map((p) => {
              const on = fitted.includes(p)
              const next =
                stats &&
                s.career &&
                !on &&
                p.tier <= tier(s) &&
                place(s.config, p, quickPoint(s.config, p), s.symmetry)
              const alt = next && complete(next) ? performanceAt(next, s.bodies[s.site]) : null
              const change = (n: number, d: number) => (n > 0 ? '+' : '') + n.toFixed(d)
              return (
                <B
                  key={p.id}
                  disabled={p.tier > tier(s)}
                  data-part={p.id}
                  a={'fit-' + p.id}
                  class={on ? 'installed' : ''}
                  label={
                    p.name +
                    ' · Tier ' +
                    p.tier +
                    ' · Impact limit ' +
                    p.impact +
                    ' m/s' +
                    ('seaIsp' in p && p.seaIsp
                      ? ' · Isp ' + Math.round(p.seaIsp) + ' s sea level / ' + p.isp + ' s vacuum'
                      : '') +
                    (p.slot === 'pod'
                      ? ' · ' + p.torque / 1000 + ' kN·m wheels · ' + p.battery + ' EC'
                      : '') +
                    (surfaceHost('upper', p)
                      ? ' · Mount on a tank or orbital stage'
                      : ' · Drag to mount or click to fit')
                  }
                >
                  <Mini part={p} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>{p.tier > tier(s) ? 'Research tier ' + p.tier : p.info}</small>
                    {alt && stats && (
                      <small class="delta">
                        {change(alt.dv - stats.dv, 0)} m/s · {change(alt.ratio - stats.ratio, 2)} TWR
                      </small>
                    )}
                  </span>
                  <span class="grip">
                    <Icon i={on ? Check : GripVertical} size={14} />
                  </span>
                </B>
              )
            })}
            {!list.length && <p>No matching parts</p>}
          </div>
        </div>
        <div class="paints">
          {paints.map((p, i) => (
            <B a={'paint-' + i} class={s.config.paint === i ? 'on' : ''} label={paintNames[i]}>
              <i style={{ background: p }}>{i === s.config.paint && <Icon i={Check} size={14} />}</i>
            </B>
          ))}
        </div>
      </div>
      <div class="panel summary">
        <Vehicle s={s} stats={stats} build />
        {s.config.pod != null && (
          <B
            a={parachute(s.config) ? 'staging' : 'addPack'}
            class="soft wide jointButton"
            i={canopyIcon}
            disabled={tier(s) < parts.chute[0].tier}
          >
            {parachute(s.config)
              ? 'Parachute fitted'
              : tier(s) < parts.chute[0].tier
                ? 'Parachute · Tier 2'
                : 'Add parachute'}
          </B>
        )}
        {stats && s.career && s.site === 2 && s.lab.level < 3 && <Stand s={s} />}
        {s.career && <Progress s={s} />}
        <h3>Assembly · {partCount}</h3>
        <div class="stackParts">
          {nodes.map((n, i) => (
            <>
              <div>
                <B data-source={String(i)} a={'category-' + n.slot} i={symbols[n.slot]}>
                  <span>{partOf(n).name}</span>
                  <Icon i={GripVertical} size={14} />
                </B>
                <B a={'discard-' + i} label={'Remove ' + partOf(n).name} i={X} size={14} />
              </div>
              {n.sides.map((m, j) => (
                <>
                  <div class="branch">
                    <B data-source={i + '-' + j} a={'category-' + m.slot} i={symbols[m.slot]}>
                      {m.copies > 1 ? m.copies + '× ' : ''}
                      {partOf(m).name}
                    </B>
                    <B
                      a={m.slot === 'utility' ? 'remove-' + mountIndex++ : 'discard-' + i + '-' + j}
                      label={'Remove ' + partOf(m).name}
                      i={X}
                      size={14}
                    />
                  </div>
                  <JointRow target={m} i={i} j={j} />
                  {m.slot === 'tank' && (
                    <div class="branch">
                      <B
                        data-source={m.engine != null ? i + '-' + j + '-engine' : undefined}
                        a="category-engine"
                        i={Flame}
                      >
                        {m.engine == null ? 'Open engine mount' : parts.engine[m.engine].name}
                      </B>
                      {m.engine != null && (
                        <B
                          a={'discard-' + i + '-' + j + '-engine'}
                          label="Remove side engines"
                          i={X}
                          size={14}
                        />
                      )}
                    </div>
                  )}
                </>
              ))}
              <JointRow target={n} i={i} />
            </>
          ))}
        </div>
        {stats && (
          <>
            <h3>Propellant</h3>
            <StageList stack={stats.stack} />
          </>
        )}
        {!stats && s.site === 2 && (
          <B a="fieldTrip" class="soft wide" i={Mountain}>
            Explore Terra
          </B>
        )}
      </div>
      {!nodes.length && !s.dragPart && (
        <div class="emptyBay">
          <Icon i={Plus} size={28} />
          <span>Drop here to start a stack</span>
        </div>
      )}
      {!s.dragPart && <StageToggle s={s} moveStage={moveStage} stats={stats} />}
      <div class="buildTools group">
        <B a="symmetry" label="Auto pairs propulsion and fins, single equipment · X" i={Copy} size={15}>
          <span>Symmetry</span> {s.symmetry === 1 ? 'Auto' : s.symmetry + '×'}
        </B>
        {nodes.length > 0 && !s.dragPart && (
          <B a="staging" i={SlidersHorizontal} size={15}>
            Staging
          </B>
        )}
        {nodes.length > 0 && (
          <small>
            {s.dragPart && s.dragSource
              ? s.dragSource.i === 0 && s.dragSource.j == null
                ? 'Move whole vehicle'
                : 'Align the dots to attach · Esc to cancel'
              : stats
                ? stats.stack.length + ' powered stage' + (stats.stack.length === 1 ? '' : 's')
                : problem(s.config)}
          </small>
        )}
      </div>
      <div class="buildBottom">
        <div class="group">
          <B a="undo" i={Undo2} disabled={!s.past.length} label="Undo" />
          <B a="redo" i={Redo2} disabled={!s.future.length} label="Redo" />
        </div>
        <Zoom s={s} />
        <B a="flightPlan" i={ClipboardList} class="soft planBuild" label="Flight plan">
          {stats ? 'Flight plan' : 'Blueprints'}
        </B>
        <span>
          {stats ? (
            <>
              TWR <b>{num(stats.ratio, 2)}</b>
            </>
          ) : (
            partCount + (partCount === 1 ? ' part' : ' parts')
          )}
        </span>
        <B a="pad" i={Check} class="primary" disabled={!stats}>
          To launchpad
        </B>
      </div>
      <div id="mount-target" hidden></div>
      <div id="attachmentNodes" />
      <div id="part-ghost" hidden>
        <span />
      </div>
    </>
  )
}
