import type { AppState } from '../app/profile.ts'
import type { Flight } from '../flight/sim.ts'
import { required } from '../required.ts'
import type { EvaMenu as Menu } from '../app/profile.ts'
import { crewMember } from '../crew.ts'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Footprints,
  ArrowUp,
  ArrowDown,
  LogOut,
  Rocket,
  Flag,
  ShieldCheck,
  Globe2,
  Save,
  Thermometer,
  Gauge,
} from 'lucide'
import { B, Icon, num, dist, time, Zoom } from './components.tsx'
import { terraSites, closestSite } from '../world/terra.ts'
import { crewed } from '../vehicle/parts.ts'
import { padVehicle } from '../world/spaceport.ts'
import { fieldTarget } from '../world/survey.ts'
import { nearbyActions, packFuel, packCapacity, packAcceleration } from '../flight/eva.ts'
import { Clock } from './clock.tsx'
import { stats } from '../flight/propulsion.ts'
import { canReturn, canLand, canDeployGear } from '../flight/expedition.ts'

export function FlightActions({ f, director }: { f: Flight; director: boolean }) {
  return (
    <>
      {canDeployGear(f) && (
        <B a="gear" i={Flag} class="soft wide">
          {f.gear ? 'Retract gear' : 'Deploy gear'}
        </B>
      )}
      {director && canLand(f) && (
        <B a="land" i={Flag} class="primary wide">
          Land on {f.b.name}
        </B>
      )}
      {director && canReturn(f) && (
        <B a="return" class="soft wide" i={Globe2}>
          {f.b.id === 2 ? 'Deorbit' : 'Return to Terra'}
        </B>
      )}
    </>
  )
}
function Survey({ f, target }: { f: Flight; target: NonNullable<ReturnType<typeof fieldTarget>> }) {
  if (!f.walk) return null
  const scale = 44 / Math.max(12, Math.hypot(f.walk.x, f.walk.z))
  const map = (n: number) => 50 + n * scale
  const px = map(f.walk.x),
    py = map(f.walk.z)
  const x = map(target.x),
    y = map(target.z)
  return (
    <>
      <div class="surveyScreen">
        <svg viewBox="0 0 100 100" aria-label="Survey radar">
          <g fill="none" stroke="#bad5fc40" stroke-width=".5">
            <path d="M50 0V100 M0 50H100" />
            <circle cx="50" cy="50" r="20" />
            <circle cx="50" cy="50" r="40" />
          </g>
          <g transform={'rotate(' + ((f.walk.bearing ?? 0) * 180) / Math.PI + ' 50 50)'}>
            <path d="M46 54L50 45L54 54Z" fill="#ffad67" />
            <path d={'M' + px + ' ' + py + ' L' + x + ' ' + y} stroke="#85ffdc" stroke-dasharray="2 3" />
            <circle cx={x} cy={y} r={Math.max(3, 1.65 * scale)} stroke="#72ffd9" fill="#68f5be40" />
            <circle cx={px} cy={py} r="3" fill="white" />
          </g>
        </svg>
        <small>{target.collected ? 'Lander' : f.survey?.material}</small>
        <strong>
          {target.near ? (target.collected ? 'In range' : 'In reach') : target.distance.toFixed(1) + ' m'}
        </strong>
      </div>
    </>
  )
}
function FieldMap({ f, site }: { f: Flight; site: ReturnType<typeof closestSite> }) {
  if (!f.walk) return null
  const dots = terraSites(f)
  const { x, z } = f.walk
  const scale = 42 / Math.max(90, Math.hypot(x, z), ...dots.map((p) => Math.hypot(p.x - x, p.z - z)))
  const east = (n: number) => 50 + (n - x) * scale
  const south = (n: number) => 50 + (n - z) * scale
  return (
    <div class="surveyScreen">
      <svg viewBox="0 0 100 100" aria-label="Terra survey map">
        <g stroke="#bceaff38" fill="none" stroke-width=".5">
          <circle cx="50" cy="50" r="44" />
          <circle cx="50" cy="50" r="22" />
          <path d="M50 6V94M6 50H94" />
        </g>
        <g transform={'rotate(' + ((f.walk.bearing ?? 0) * 180) / Math.PI + ' 50 50)'}>
          <circle cx={east(0)} cy={south(0)} r="3.5" fill="none" stroke="#ffad67" stroke-width="1.4" />
          {dots.map((p) => (
            <circle
              cx={east(p.x)}
              cy={south(p.z)}
              r="2.6"
              stroke="#75efc4"
              fill={f.findings?.includes(p.id) ? '#75efc4' : '#12333f'}
            />
          ))}
          <circle cx="50" cy="50" r="2.2" fill="white" />
        </g>
      </svg>
      <small>{site?.name ?? 'Survey complete'}</small>
      <strong>{site ? dist(site.distance) : '5 / 5'}</strong>
    </div>
  )
}
function WalkPad() {
  return (
    <div class="walkPad">
      {['Up', 'Left', 'Down', 'Right'].map((dir, i) => (
        <B a={'walk' + dir} label={'Walk ' + dir.toLowerCase()}>
          {'↑←↓→'[i]}
        </B>
      ))}
    </div>
  )
}
function CrewPicker({ id }: { id: string }) {
  const member = crewMember(id)
  return (
    <div class="crewPicker" role="group" aria-label="EVA crew">
      <B a="crewPrev" i={ChevronLeft} label="Previous EVA crew member" />
      <span aria-live="polite">
        <b>{member.name}</b>
        <small>{member.helmet ?? 'No helmet'}</small>
      </span>
      <B a="crewNext" i={ChevronRight} label="Next EVA crew member" />
    </div>
  )
}
function EvaMenu({ f, menu, actions }: { f: Flight; menu: Menu; actions: ReturnType<typeof nearbyActions> }) {
  const { id, x, y, inspect } = menu
  const site = terraSites(f).find((site) => site.id === id)
  const home = id === 'home'
  const target = fieldTarget(f)
  const point = site ?? (home ? (target?.collected ? target : { x: 0, z: 0 }) : f.survey)
  if (!point || !f.walk) return null
  const distance = Math.hypot(point.x - f.walk.x, point.z - f.walk.z)
  const name =
    site?.name ??
    (home ? (f.fieldTrip ? (padVehicle(f) ? 'Rocket' : 'Base camp') : 'Lander') : f.survey?.material)
  const items = actions.filter((item) => item.id === id)
  const found = site && f.findings?.includes(id)
  const status = found
    ? 'Surveyed'
    : home && f.fieldTrip && packFuel(f.walk) === packCapacity
      ? 'RCS full'
      : f.walk.jump
        ? 'Land to interact'
        : home && f.fieldTrip
          ? 'Refill within 5 m'
          : home
            ? 'Move closer to board'
            : site
              ? 'Move within 4 m'
              : 'Move closer to sample'
  const details = site
    ? found
      ? site.finding
      : { rock: 'Rock outcrop', relay: 'Telemetry station', grove: 'Cedar habitat' }[site.kind]
    : home
      ? f.fieldTrip
        ? 'Return here to refill your EVA pack.'
        : num(f.stages.reduce((v, s) => v + s.fuel, 0)) + ' kg main fuel · Boarding refills your pack.'
      : f.b.name + ' · ' + f.survey?.material + ' sample site'
  const style = {
    left: 'clamp(8px, ' + (x - 92) + 'px, 100% - 192px)',
    ...(y > window.innerHeight / 2 ? { bottom: 'calc(100% - ' + (y - 10) + 'px)' } : { top: y + 10 + 'px' }),
  }
  return (
    <div role="group" aria-label={name} class="evaMenu" style={style}>
      <div>
        <b>{name}</b>
        <B a="closeEvaMenu" i={X} size={15} label="Close actions" />
      </div>
      <small>
        {num(distance, 1)} m{!items.length && ' · ' + status}
      </small>
      {items.map(({ action, label }) => (
        <B key={action} a={action}>
          {label}
        </B>
      ))}
      <B a="inspectEva" aria-expanded={!!inspect}>
        {inspect ? 'Hide details' : 'Inspect'}
      </B>
      {inspect && <p>{details}</p>}
    </div>
  )
}
function EvaHud({ s }: { s: AppState }) {
  const f = required(s.f)
  const w = required(f.walk),
    jump = w.jump
  const fuel = Math.ceil((1000 * packFuel(w)) / packCapacity) / 10
  const canLift = packAcceleration(w) > f.b.gravity
  const target = fieldTarget(f)
  const terra = f.b.id === 2
  const range = Math.hypot(w.x, w.z)
  const actions = nearbyActions(f)
  return (
    <>
      <div class="evaKit">
        <CrewPicker id={s.explorer} />
        <div class="evaInfo">
          <span>
            <b>{f.b.name}</b> · {f.fieldTrip ? (padVehicle(f) ? 'Rocket' : 'Pad') : terra ? 'Pod' : 'Ship'}{' '}
            {dist(range)}
            <small>
              {terra
                ? (f.findings?.length ?? 0) + ' / 5 sites'
                : f.samples.includes(f.b.id)
                  ? 'Sample secured'
                  : f.b.terrain}
            </small>
          </span>
          {f.fieldTrip && <B a="endSurvey" i={LogOut} label="Return to spaceport" />}
        </div>
      </div>
      {terra && <FieldMap f={f} site={closestSite(f)} />}
      {target && <Survey f={f} target={target} />}
      {!terra && !target && range > 5 && (
        <Survey f={f} target={{ x: 0, z: 0, collected: true, distance: range, near: false }} />
      )}
      <WalkPad />
      <div class="evaKeys">
        <kbd>WASD</kbd> Move <kbd>Space</kbd> Jump <kbd>R</kbd> Pack
      </div>
      <div class="evaPack">
        {jump && (
          <div class="evaAltitude">
            {num(jump.height, 1)} m · {jump.velocity >= 0 ? '↑' : '↓'} {num(Math.abs(jump.velocity), 1)} m/s
          </div>
        )}
        {w.rcs && (
          <small class={!jump && !canLift ? 'gravityHint' : 'jetHint'}>
            {!jump && !canLift ? (
              'Jump first · high gravity'
            ) : (
              <>
                <kbd>Shift</kbd> Up <kbd>C</kbd> Down
              </>
            )}
          </small>
        )}
        {!fuel && <small>{f.fieldTrip ? 'Refill at camp' : 'Board to refill'}</small>}
        <B
          a="rcs"
          class="packMeter"
          aria-pressed={!!w.rcs}
          aria-keyshortcuts="R"
          disabled={s.pause || !fuel}
          title="Toggle RCS pack (R)"
        >
          <span>RCS {w.rcs ? 'ON' : 'OFF'}</span>
          <b>{fuel}%</b>
          <i style={{ width: fuel + '%' }} />
        </B>
        <div class="evaThrusters">
          {w.rcs && (
            <>
              <B a="jetDown" i={ArrowDown} label="Thrust down" disabled={!jump || s.pause} />
              <B a="jetUp" i={ArrowUp} label="Thrust up" disabled={s.pause} />
            </>
          )}
          <B a="jump" class="jumpButton" aria-keyshortcuts="Space" disabled={!!jump || s.pause}>
            Jump
          </B>
        </div>
      </div>
      {s.evaMenu?.walk === w && !s.pause ? (
        <EvaMenu menu={s.evaMenu} f={f} actions={actions} />
      ) : (
        !!actions.length &&
        !s.pause && (
          <div class="evaPrompt">
            {actions.map(({ action, label }) => (
              <B key={action} a={action}>
                <kbd>{action === 'eva' || action === 'endSurvey' ? 'B' : 'E'}</kbd>
                {label}
              </B>
            ))}
          </div>
        )
      )}
    </>
  )
}

export function Surface({ s }: { s: AppState }) {
  const f = required(s.f),
    terra = f.b.id === 2
  return (
    <>
      <Clock s={s} />
      {f.eva ? (
        <EvaHud s={s} />
      ) : (
        <>
          <div class="panel surfaceLog">
            <div class="status">
              <i />
              {f.capsule ? 'Recovery zone' : 'Touchdown'}
            </div>
            <h2>{f.b.name}</h2>
            <p>
              {s.pilot === 'coach' && f.survey && !f.capsule
                ? 'Relaunch, then choose Return to Terra in orbit.'
                : f.b.terrain}
            </p>
            <div class="summaryLine">
              <small>Landing speed</small>
              <b>{num(f.touchdown?.speed ?? 0, 2)} m/s</b>
            </div>
            {f.touchdown?.suspension && (
              <div class="summaryLine">
                <small>Suspension</small>
                <b>
                  {num(f.touchdown.suspension.compression * 100)}% ·{' '}
                  {num(f.touchdown.suspension.absorbed / 1000, 1)} kJ
                </b>
              </div>
            )}
            {!!f.touchdown?.damage?.length && (
              <div class="impactLog">
                Lost ·{' '}
                {f.touchdown.damage.map((d) => (d.copies > 1 ? d.copies + '× ' : '') + d.name).join(', ')}
              </div>
            )}
            <div class="summaryLine">
              <small>Mission time</small>
              <b>{time(f.t)}</b>
            </div>
            <div class="summaryLine">
              <small>Samples</small>
              <b>{f.samples.length + (f.fieldSamples ?? 0)}</b>
            </div>
            <B a="program" class="soft wide" i={Save}>
              Mission control
            </B>
          </div>
          <div class="surfaceActions group">
            {crewed(f.config) && (
              <B a="eva" class="soft" i={Footprints}>
                {terra ? 'Explore Terra' : 'Start EVA'}
              </B>
            )}
            {!f.capsule && stats(f.stages).thrust > stats(f.stages).mass * f.b.gravity && (
              <B a="relaunch" i={Rocket} class="primary">
                Relaunch
              </B>
            )}
            <B a="recover" class={f.capsule ? 'primary' : 'soft'} i={ShieldCheck}>
              {f.capsule ? 'Recover flight' : 'End flight'}
            </B>
          </div>
          <div class="flightZoom">
            <Zoom s={s} />
          </div>
        </>
      )}
      {s.pause && (
        <B a="pause" class="primary resume">
          Resume
        </B>
      )}
    </>
  )
}
export function LoadPanel({ f }: { f: Flight }) {
  return (
    <div class={'thermal ' + (f.load > 0.9 || f.temperature > (f.capsule ? 1500 : 800) ? 'warning' : '')}>
      <span title="Skin temperature">
        <Icon i={Thermometer} size={15} />
        {num(f.temperature)} K
      </span>
      <span title="Structural load">
        <Icon i={Gauge} size={15} />
        {num(f.load * 100)}% load
      </span>
    </div>
  )
}
