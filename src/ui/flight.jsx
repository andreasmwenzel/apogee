/** @jsxImportSource preact */
import {
  X,
  Target,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  EyeOff,
  ArrowUpRight,
  Orbit,
  MoveUp,
  Wind,
  Gauge,
  Layers,
  ChevronLeft,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  Crosshair,
  Undo2,
  RotateCcw,
  Redo2,
  Navigation2,
} from 'lucide'
import { wheelSystem } from '../flight/wheels.js'
import { rcsSupply } from '../flight/rcs.js'
import { timeToAngle } from '../flight/maneuvers.js'
import { Clock } from './clock.jsx'
import { canExchange, separation } from '../fleet/rendezvous.js'
import { canDock, range } from '../flight/docking.js'
import { FlightActions, Surface, LoadPanel } from './expedition.jsx'
import { manualCue, pitchGuide } from '../flight/coach.js'
import { relative, surfaceMotion } from '../flight/rotation.js'
import { terrainAt } from '../world/surface.js'
import { measure, rad, stats, orbitTarget } from '../flight/sim.js'
import { periapsis, B, Icon, Row, num, dist, time, Zoom } from './components.jsx'
export const transferStatus = (f) =>
  f.transfer &&
  f.transfer.target.name +
    ' · ' +
    (f.transfer.leg === 'Wait'
      ? 'Waiting for alignment'
      : f.transfer.leg + ' ' + time(Math.max(0, f.transfer.eta - f.t)))
export function StageList({ stack }) {
  return (
    <div class="stack">
      {stack.map((st, i) => (
        <div class={'stageRow ' + (i ? '' : 'current')} key={stack.length - i}>
          <span>{String(stack.length - i).padStart(2, '0')}</span>
          <div>
            <label id={i === 0 ? 'stageName' : null}>
              {st.name}
              <b>{num((100 * st.fuel) / (st.full || 1))}%</b>
            </label>
            <div class="fuel">
              <i style={{ transform: 'scaleX(' + st.fuel / (st.full || 1) + ')' }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
const modes = [
  ['free', Crosshair, 'Free'],
  ['prograde', Navigation2, 'Prograde'],
  ['retrograde', Undo2, 'Retrograde'],
  ['up', ArrowUp, 'Radial out'],
  ['down', ArrowDown, 'Radial in'],
]
function assistTip(f) {
  const target = orbitTarget(f.b, f.config)
  if (f.phase === 'Coast to apoapsis') return 'Coasting · Burn in ~' + Math.ceil(f.ignitionIn) + ' s'
  if (f.phase === 'Circularizing') return 'Burning east to raise periapsis'
  if (f.phase === 'Gravity turn') return 'Turning east · Target ' + dist(target)
  return 'Climbing · Target ' + dist(target)
}
function Motion({ f, m }) {
  const horizontal = m.alt < f.b.H || f.gear ? surfaceMotion(f, m).horizontal : m.horizontal
  const ap = Number.isFinite(m.ap) && m.horizontal > 0.001 && m.vr > 0 ? timeToAngle(f, Math.PI) : null
  return (
    <div class="motion">
      <span>
        Vertical <b>{num(m.vr, 1)} m/s</b>
      </span>
      <span>
        Horizontal <b>{num(horizontal, 1)} m/s</b>
      </span>
      {ap !== null && (
        <span>
          Time to Ap <b>{time(ap)}</b>
        </span>
      )}
    </div>
  )
}
function PilotCue({ f, cue }) {
  const { title, pitch, prompt, urgent } = cue
  const { error, projected, steer } = pitchGuide(f, pitch ?? 0)
  const offset = (value) => Math.max(-48, Math.min(48, value * 2))
  return (
    <div id="tip" class={'pilotCue' + (urgent ? ' urgent' : '')}>
      <div>
        <strong aria-live="polite">{title}</strong>
        {pitch !== undefined && <span>Target {pitch}°</span>}
      </div>
      {pitch !== undefined && (
        <div class="cueControls">
          <B a="ccw" label="Hold to pitch left · A" class={steer < 0 ? 'correct' : ''}>
            A
          </B>
          <div class="pitchTrack" aria-hidden="true">
            <i style={{ left: 50 + offset(projected) + '%' }} />
            <b style={{ left: 50 + offset(error) + '%' }} />
          </div>
          <B a="cw" label="Hold to pitch right · D" class={steer > 0 ? 'correct' : ''}>
            D
          </B>
        </div>
      )}
      <span>{prompt}</span>
    </div>
  )
}
const translations = [
  ['forward', 'H', 'Forward', 'Fwd'],
  ['dorsal', 'I', 'Up', '↑'],
  ['aft', 'N', 'Back', 'Aft'],
  ['port', 'J', 'Left', '←'],
  ['ventral', 'K', 'Down', '↓'],
  ['starboard', 'L', 'Right', '→'],
]
function RocketRcs({ f, paused }) {
  const { fuel, capacity } = rcsSupply(f.stages)
  if (!capacity || f.docked || f.capsule) return null
  return (
    <div class="rocketRcs">
      {f.rcs && (
        <div class="translatePad">
          {translations.map(([a, key, name, icon]) => (
            <B a={a} label={'Translate ' + name + ' · ' + key} disabled={paused}>
              {icon}
              <kbd>{key}</kbd>
            </B>
          ))}
        </div>
      )}
      <B
        a="rcs"
        class="rcsSwitch"
        aria-pressed={!!f.rcs}
        disabled={!fuel || paused}
        label={'Toggle RCS · R · ' + num(fuel, 1) + ' kg remaining'}
      >
        RCS {f.rcs ? 'ON' : 'OFF'} <b>{Math.ceil((fuel * 1000) / capacity) / 10}%</b>
      </B>
    </div>
  )
}
function WheelControl({ f, paused }) {
  const active = f.wheels !== false
  const { torque, roll, battery } = wheelSystem(f.config, f.stages.length)
  const charge = f.wheelCharge ?? 1
  const level = Math.ceil(charge * 1000) / 10
  return (
    <B
      a="wheels"
      class="wide wheelControl"
      aria-pressed={active}
      disabled={paused}
      label={`Reaction wheels · ${torque / 1000} kN·m pitch/yaw · ${num(roll / 1000, 1)} kN·m roll · ${num(charge * battery)} / ${battery} EC`}
    >
      <Icon i={RotateCcw} size={14} />
      <span>Wheels {active ? 'on' : 'off'}</span>
      <b class={level < 15 ? 'low' : ''}>{level}% EC</b>
    </B>
  )
}

export function Flight({ s }) {
  const f = s.f,
    m = measure(f),
    status = f.node
      ? (f.node.armed ? 'Burn' : 'Node') + ' in ' + time(Math.ceil(f.node.at - f.t))
      : transferStatus(f),
    hold = f.hold || (f.align ? 'prograde' : 'free')
  const partner = s.owned?.find((o) => canExchange(f, o))
  const cue = s.pilot === 'coach' && manualCue(f, m)
  const director = s.director || s.pilot === 'assist' || f.auto
  const surface = m.alt < f.b.H || f.gear
  if (f.landed) return <Surface s={s} />
  return (
    <>
      <Clock s={s} />
      {partner && (
        <>
          <span class="shipTag" id="ownTag">
            {s.name}
            <small>In control</small>
          </span>
          <B class="shipTag" id="otherTag" a={'take-' + partner.id} label={'Fly ' + partner.name}>
            {partner.name}
            <small>{dist(separation(f, partner.at(f.t)).range)} · Switch</small>
          </B>
        </>
      )}
      <div class="panel instruments">
        <div class="status">
          <i />
          <span id="phase">
            {f.b.name} / {f.phase}
          </span>
        </div>
        <div class="readings">
          <div>
            <small>{f.gear ? 'Radar alt' : 'Altitude'}</small>
            <strong id="alt">{dist(m.alt - (f.gear ? terrainAt(f.b, m, f.t) : 0))}</strong>
          </div>
          <div>
            <small>{surface ? 'Surface' : 'Orbital'} speed</small>
            <strong id="speed">{num(surface ? relative(f).v : m.v)} m/s</strong>
          </div>
        </div>
        <B class="quickOrbit" a="telemetry" label="Flight telemetry · V" aria-expanded={!!s.debug}>
          <span>
            Ap <b>{dist(m.ap)}</b>
          </span>
          <span>
            Pe <b>{periapsis(m)}</b>
          </span>
          <Icon i={s.debug ? ChevronUp : ChevronDown} size={14} />
        </B>
      </div>
      <div class="panel guidance">
        {f.docked ? (
          <div class="controlMode">
            <div class="status">
              <i />
              Meridian station
            </div>
            <h3>Docked</h3>
            <small>Depot · {num(f.stationFuel)} kg remaining</small>
            <B
              a="refuel"
              class="soft wide"
              disabled={!f.stationFuel || !f.stages.some((t) => t.fuel < t.full - 1)}
            >
              Transfer fuel
            </B>
            <B a="undock" class="primary wide">
              Undock
            </B>
          </div>
        ) : f.guidance ? (
          <div class="controlMode">
            <div class="status">
              <i />
              Flight director
            </div>
            <h3>{f.guidance}</h3>
            <small id="tip">
              {f.dock
                ? 'Meridian · ' + dist(range(f))
                : f.capsule
                  ? f.chute
                    ? 'Canopy ' + num(f.chute * 100) + '%'
                    : 'Shield · ' + num((100 * f.shield) / 48) + '% left'
                  : f.gear
                    ? 'Landing gear deployed'
                    : 'Target · Terra'}
            </small>
            {f.capsule ? (
              <LoadPanel f={f} />
            ) : (
              <B class="soft wide" a="abort">
                Take control
              </B>
            )}
          </div>
        ) : (
          <>
            {s.pilot !== 'assist' && !f.auto && !f.transfer && !f.node && (
              <B a="director" i={Target} aria-expanded={director}>
                Flight director <Icon i={director ? ChevronUp : ChevronDown} size={14} />
              </B>
            )}
            {director && !f.transfer && !f.node && (
              <B a="auto" i={Target} label="Toggle orbit assist" class={f.auto ? 'on' : ''}>
                Orbit assist <b>{f.auto ? 'ON' : 'OFF'}</b>
              </B>
            )}
            {cue ? (
              <PilotCue cue={cue} f={f} />
            ) : status || f.auto ? (
              <small id="tip" class="activeGuidance">
                {status || assistTip(f)}
              </small>
            ) : (
              <Motion f={f} m={m} />
            )}
            {partner && (
              <B a={'visit-' + partner.id} class="primary wide" i={Orbit}>
                Transfer fuel
              </B>
            )}
            {f.node ? (
              <B a={f.node.armed ? 'disarm' : 'map'} class="soft wide" i={Orbit}>
                {f.node.armed ? 'Cancel burn' : 'Edit maneuver'}
              </B>
            ) : f.transfer ? (
              <B a="abort" class="soft wide">
                Stop guidance
              </B>
            ) : director && f.orbit && !f.auto && f.b.children.length && f.b.id ? (
              <B a="moons" i={Orbit} class="soft wide">
                Explore moons
              </B>
            ) : null}
            <FlightActions f={f} director={director} />
            {director && canDock(f) && (
              <B a="dock" class="soft wide" i={Target}>
                Dock at Meridian
              </B>
            )}
            {(s.controls || f.wheels === false || f.wheelCharge < 0.15) && (
              <WheelControl f={f} paused={s.pause} />
            )}
            <div class={'sas ' + (s.controls ? 'open' : '')}>
              {modes.map(([k, i, name]) => (
                <B
                  a={'hold-' + k}
                  i={i}
                  label={name}
                  class={!f.auto && !f.transfer && hold === k ? 'on' : ''}
                >
                  {name}
                </B>
              ))}
            </div>
          </>
        )}
      </div>
      <RocketRcs f={f} paused={s.pause} />
      <div class="hudTools">
        <B a="controls" i={SlidersHorizontal} aria-pressed={!!s.controls} label="Flight controls" />
        <B a="cinema" i={EyeOff} label={f.rcs ? 'Hide instruments · Shift H' : 'Hide instruments · H'} />
      </div>
      <div class={'flightZoom ' + (s.controls ? 'open' : '')}>
        <Zoom s={s} />
      </div>
      <div class={f.capsule || f.docked ? 'flightDeck recovery' : 'flightDeck'}>
        <div class="panel throttle">
          <label for="power">
            Throttle <b id="percent">{num(f.throttle * 100)}%</b>
          </label>
          <input type="range" min="0" max="100" id="power" value={Math.round(f.throttle * 100)} />
          <div>
            <B a="cut" class="soft">
              Cut <kbd>X</kbd>
            </B>
            <B a="max" class="soft">
              Full <kbd>Z</kbd>
            </B>
          </div>
          <small>
            Available Δv <b>{num(stats(f.stages).dv)} m/s</b>
          </small>
        </div>
        <div class={'attitude ' + (s.controls ? 'open' : '')}>
          <div class="angles">
            <span>
              Pitch <b id="pitch">{num(f.pitch / rad)}°</b>
            </span>
            <span>
              HDG <b>{String(Math.round(450 - f.yaw / rad) % 360).padStart(3, '0')}°</b>
            </span>
          </div>
          <canvas
            id="ball"
            width="416"
            height="416"
            aria-label="Navigation ball showing attitude and velocity"
          />
          {[-1, 1].map((d) => (
            <div class={'axis ' + (d === 1 ? 'right' : 'left')}>
              <B
                a={d === 1 ? 'rollR' : 'rollL'}
                i={d === 1 ? Redo2 : Undo2}
                label={
                  d === 1
                    ? f.rcs
                      ? 'Roll right · O'
                      : 'Roll right · L'
                    : f.rcs
                      ? 'Roll left · U'
                      : 'Roll left · J'
                }
              >
                <kbd>{d === 1 ? (f.rcs ? 'O' : 'L') : f.rcs ? 'U' : 'J'}</kbd>
              </B>
              <B
                a={d === 1 ? 'cw' : 'ccw'}
                i={d === 1 ? ChevronRight : ChevronLeft}
                label={d === 1 ? 'Pitch right · D' : 'Pitch left · A'}
              >
                <kbd>{d === 1 ? 'D' : 'A'}</kbd>
              </B>
              <B a={d === 1 ? 'yawR' : 'yawL'} label={d === 1 ? 'Yaw right · E' : 'Yaw left · Q'}>
                Yaw <kbd>{d === 1 ? 'E' : 'Q'}</kbd>
              </B>
            </div>
          ))}
        </div>
        <div class="panel stages">
          <StageList stack={f.stages} />
          <B
            a="stage"
            i={Layers}
            label="Separate stage"
            class="primary wide"
            disabled={s.pause || f.stages.length < 2}
          >
            Stage <kbd>SPACE</kbd>
          </B>
        </div>
      </div>
    </>
  )
}

export function Diagnostics({ s, span }) {
  const f = s.f,
    b = f?.b || s.bodies[s.view === 'map' ? s.selected : s.site]
  const m = f && measure(f)
  return (
    <div class="debugPanel panel">
      <div class="title">
        <strong>Debug · {b.name}</strong>
        <B a="debug" label="Close debug panel" i={X} />
      </div>
      <Row i={Gauge} label="Gravity at surface">
        {num(b.gravity, 2)} m/s²
      </Row>
      {s.view === 'map' ? (
        <Row i={Orbit} label="Map span">
          {dist(span)}
        </Row>
      ) : (
        <>
          <Row i={Gauge} label="Camera zoom">
            {num(s.camera.zoom, 2)}×
          </Row>
          <Row i={Navigation2} label="Azimuth / tilt">
            {num(s.camera.azimuth / rad)}° / {num(s.camera.tilt / rad)}°
          </Row>
        </>
      )}
      {f && (
        <>
          {' '}
          <Row i={Wind} label="Surface speed">
            {num(relative(f).v, 1)} m/s
          </Row>
          <Row i={Orbit} label="Inertial speed">
            {num(m.v, 1)} m/s
          </Row>
          <section id="data">
            <Row i={ArrowUpRight} label="Apoapsis">
              {dist(m.ap)}
            </Row>
            <Row i={Orbit} label="Periapsis">
              {periapsis(m)}
            </Row>
            <Row i={MoveUp} label="Vertical">
              {num(m.vr)} m/s
            </Row>
            <Row i={Navigation2} label="Inclination">
              {m.horizontal < 0.05 ? '—' : num(m.inclination / rad, 1) + '°'}
            </Row>
            <Row i={Wind} label="Dynamic q">
              {num(f.q / 1000, 1)} kPa
            </Row>
            <Row i={Gauge} label="G-load">
              {num(f.gLoad, 1)} g
            </Row>
            {!f.capsule && <LoadPanel f={f} />}
          </section>
        </>
      )}
    </div>
  )
}
