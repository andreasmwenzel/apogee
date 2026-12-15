/** @jsxImportSource preact */
import { crewMember } from '../crew.js'
import {
  ChevronLeft,
  ChevronRight,
  Footprints,
  FlaskConical,
  Rocket,
  Flag,
  ShieldCheck,
  Globe2,
  Save,
  Thermometer,
  Gauge,
} from 'lucide'
import { B, Icon, num, dist, time, Zoom } from './components.jsx'
import { terraSites, closestSite } from '../world/terra.js'
import { crewed } from '../vehicle/parts.js'
import { padVehicle } from '../world/spaceport.js'
import { fieldTarget } from '../world/survey.js'
import { Clock } from './clock.jsx'
import { canReturn, canLand, canRecover, canDeployGear } from '../flight/expedition.js'

export function FlightActions({ f, director }) {
  return (
    <>
      {canDeployGear(f) && (
        <B a="gear" i={Flag} class="soft wide">
          {f.gear ? 'Retract gear' : 'Deploy gear'}
        </B>
      )}
      {canRecover(f) && (
        <B a="entry" i={ShieldCheck} class="primary wide">
          Arm recovery
        </B>
      )}
      {director && canLand(f) && (
        <B a="land" i={Flag} class="primary wide">
          Land on {f.b.name}
        </B>
      )}
      {director && canReturn(f) && (
        <B a="return" class="soft wide" i={Globe2}>
          {f.b.id === 2 ? 'Deorbit & recover' : 'Return to Terra'}
        </B>
      )}
    </>
  )
}
function Survey({ f, target }) {
  const map = (n) => 50 + n * 3.6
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
          <path d="M46 54L50 45L54 54Z" fill="#ffad67" />
          <path d={'M' + px + ' ' + py + ' L' + x + ' ' + y} stroke="#85ffdc" stroke-dasharray="2 3" />
          <circle cx={x} cy={y} r="6" stroke="#72ffd9" fill="#68f5be40" />
          <circle cx={px} cy={py} r="3" fill="white" />
        </svg>
        <small>{target.collected ? 'Lander' : f.survey.material}</small>
        <strong>
          {target.near ? (target.collected ? 'In range' : 'In reach') : target.distance.toFixed(1) + ' m'}
        </strong>
      </div>
    </>
  )
}
function FieldMap({ f, site }) {
  const dots = terraSites(f),
    scale = 43 / Math.max(90, Math.abs(f.walk.x), Math.abs(f.walk.z))
  const pos = (n) => 50 + n * scale
  return (
    <div class="surveyScreen">
      <svg viewBox="0 0 100 100" aria-label="Terra survey map">
        <g stroke="#bceaff38" fill="none" stroke-width=".5">
          <circle cx="50" cy="50" r="44" />
          <circle cx="50" cy="50" r="22" />
          <path d="M50 6V94M6 50H94" />
        </g>
        <g transform={'rotate(' + ((f.walk.bearing ?? 0) * 180) / Math.PI + ' 50 50)'}>
          <path fill="#ffad67" d="M47 53L50 46L53 53Z" />
          {dots.map((p) => (
            <circle
              cx={pos(p.x)}
              cy={pos(p.z)}
              r="2.6"
              stroke="#75efc4"
              fill={f.findings?.includes(p.id) ? '#75efc4' : '#12333f'}
            />
          ))}
          <circle cx={pos(f.walk.x)} cy={pos(f.walk.z)} r="2.2" fill="white" />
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
function CrewPicker({ id }) {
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
export function Surface({ s }) {
  const f = s.f,
    terra = f.b.id === 2,
    site = terra && f.eva ? closestSite(f) : null,
    target = terra ? null : fieldTarget(f),
    crew = crewed(f.config),
    rocket = crew && padVehicle(f),
    origin = rocket ? 'rocket' : f.fieldTrip ? 'pad' : terra ? 'capsule' : 'lander'
  return (
    <>
      <Clock s={s} />
      {terra && f.eva && <FieldMap f={f} site={site} />}
      {f.eva && <WalkPad />}
      {target && <Survey f={f} target={target} />}
      <div class="panel surfaceLog">
        <div class="status">
          <i />
          {f.fieldTrip && !rocket
            ? 'Field survey'
            : f.capsule && !f.eva
              ? 'Recovery zone'
              : f.eva
                ? 'Surface EVA'
                : 'Touchdown'}
        </div>
        <h2>{f.b.name}</h2>
        <p>
          {terra && f.eva
            ? 'Meridian Valley · ' + (f.findings?.length ?? 0) + ' / 5 sites'
            : s.pilot !== 'coach'
              ? f.b.terrain
              : target
                ? target.collected
                  ? 'Follow the line back to the lander.'
                  : 'Move the white dot into the green ring with WASD or the arrows.'
                : f.eva
                  ? 'Explore with WASD or the arrow keys.'
                  : f.survey && !f.capsule
                    ? 'Relaunch, then choose Return to Terra in orbit.'
                    : f.b.terrain}
        </p>
        <div class="summaryLine">
          <small>{f.eva ? 'From ' + origin : 'Landing speed'}</small>
          <b>{f.eva ? dist(Math.hypot(f.walk.x, f.walk.z)) : num(f.touchdown.speed, 2) + ' m/s'}</b>
        </div>
        <div class="summaryLine">
          <small>Mission time</small>
          <b>{time(f.t)}</b>
        </div>
        <div class="summaryLine">
          <small>Samples</small>
          <b>{f.samples.length + (f.fieldSamples ?? 0)}</b>
        </div>
        {f.eva && <CrewPicker id={s.explorer} />}
        <B a="program" class="soft wide" i={Save}>
          Mission control
        </B>
      </div>
      <div class="surfaceActions group">
        {f.fieldTrip && (
          <B a="endSurvey" class="soft">
            {rocket && Math.hypot(f.walk.x, f.walk.z) <= 5 ? 'Board rocket' : 'Spaceport'}
          </B>
        )}
        {!f.fieldTrip && crew && (
          <B
            a="eva"
            class="soft"
            i={Footprints}
            disabled={terra ? f.eva && Math.hypot(f.walk.x, f.walk.z) > 5 : target?.collected && !target.near}
          >
            {f.eva ? 'Board' : terra ? 'Explore Terra' : 'Start EVA'}
          </B>
        )}
        {terra && f.eva ? (
          <B a="sample" i={FlaskConical} class="primary" disabled={!site || site.distance > 4}>
            {site?.action ?? 'Survey complete'}
          </B>
        ) : f.eva ? (
          <B
            a="sample"
            i={FlaskConical}
            class="primary"
            disabled={f.samples.includes(f.b.id) || target?.near === false}
          >
            {f.samples.includes(f.b.id) ? 'Sample secured' : 'Take sample'}
          </B>
        ) : (
          !f.capsule && (
            <B a="relaunch" i={Rocket} class="primary">
              Relaunch
            </B>
          )
        )}
        {!f.eva && (
          <B a="recover" class={f.capsule ? 'primary' : 'soft'} i={ShieldCheck}>
            {f.capsule ? 'Recover flight' : 'End flight'}
          </B>
        )}
      </div>
      <div class="flightZoom">
        <Zoom s={s} />
      </div>
      {s.pause && (
        <B a="pause" class="primary resume">
          Resume
        </B>
      )}
    </>
  )
}
export function LoadPanel({ f }) {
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
