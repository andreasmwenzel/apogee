import type { AppState } from '../app/profile.ts'
import type { Flight } from '../flight/sim.ts'
import type { FleetState } from '../fleet/client.ts'
import type { MapObject } from '../map/sandbox.ts'
import type { EditNode } from '../app/controllers.ts'
import { Lock, LockOpen, Satellite, RadioTower, Rocket, Timer, Radio, Users, MoveDown } from 'lucide'
import { mapObjects, orbitReadout } from '../map/sandbox.ts'
import { mapTime } from '../world/ephemeris.ts'
import { WorldClock, PreviewClock } from './light.tsx'
import { Grid2x2, Sun, ChevronDown, ChevronUp, PanelLeftClose, PanelLeftOpen } from 'lucide'
import { Maneuver } from './maneuver.tsx'
import { routeEstimate } from '../flight/routes.ts'
import { canExchange, separation } from '../fleet/rendezvous.ts'
import { canPlan } from '../flight/maneuvers.ts'
import { Diamond, Orbit, Globe2, MoveUp, Wind, X, MapPin, Navigation, Compass, Focus } from 'lucide'
import { planTransfer } from '../flight/moon-transfer.ts'
import { measure, rad } from '../flight/sim.ts'
import { Clock } from './clock.tsx'
import { transferStatus } from './flight.tsx'
import { periapsis, B, Row, Zoom, dist, num, time, Icon } from './components.tsx'
import { periodGap } from '../progress/program.ts'
import { planetImage } from '../render/worlds.ts'
function Fleet({ fleet, selected }: { fleet: FleetState; selected?: string | null }) {
  if (fleet.status !== 'online')
    return (
      <div class="fleetStatus">
        <Icon i={Radio} size={15} />
        {fleet.status === 'connecting' ? 'Connecting to pilots' : 'Offline flight'}
      </div>
    )
  return (
    <div class="fleet">
      <div class="fleetStatus online">
        <Icon i={fleet.sharing ? Radio : Users} size={15} />
        <strong>{fleet.callsign}</strong>
        {fleet.sharing && <b>Sharing</b>}
        <span>{fleet.count} online</span>
      </div>
      {fleet.peers.length > 0 ? (
        <div class="fleetRoster" aria-label="Pilots in orbit">
          {fleet.peers.map((peer) => (
            <B
              key={peer.id}
              a={'inspect-' + peer.id}
              i={Navigation}
              size={14}
              aria-pressed={selected === peer.id}
              label={'Follow ' + peer.name + ' around ' + peer.b.name}
            >
              {peer.name}
              <span>{peer.b.name}</span>
            </B>
          ))}
        </div>
      ) : (
        <small>{fleet.sharing ? 'No other pilots in orbit' : 'Orbits appear while pilots coast.'}</small>
      )}
    </div>
  )
}

function ObjectInfo({ object, flight }: { object: MapObject; flight: Flight | null }) {
  const gap =
    object.kind === 'pilot' && object.duration != null
      ? periodGap(flight, { b: object.b, duration: object.duration })
      : Infinity
  const m = orbitReadout(object)
  const kind =
    object.id === 'active' ? 'Active vehicle' : object.owned ? 'My fleet · ' + object.mode : object.kind
  const rate = object.rate === 0 ? 'Paused' : num(object.rate ?? 1) + '×'
  const icon = {
    pilot: Radio,
    ship: Rocket,
    station: RadioTower,
    asteroid: Orbit,
    relay: Satellite,
    probe: Satellite,
  }[object.kind]
  return (
    <>
      <div class="planetInfo craftInfo">
        <Icon i={icon} size={28} />
        <div>
          <h1>{object.name}</h1>
          <small>
            {kind === 'pilot' ? 'Live orbit · ' + rate : kind} · {object.b.name}
          </small>
        </div>
      </div>
      <div class="objectData">
        <Row i={MoveUp} label="Altitude">
          {dist(m.alt)}
        </Row>
        {(object.kind === 'pilot' || (object.owned && object.mode !== 'surface')) && (
          <>
            <Row i={MoveUp} label="Apoapsis">
              {dist(m.ap)}
            </Row>
            <Row i={MoveDown} label="Periapsis">
              {dist(m.pe)}
            </Row>
          </>
        )}
        <Row i={Navigation} label="Speed">
          {num(m.v)} m/s
        </Row>
        {m.duration && (
          <Row i={Timer} label="Period">
            {time(m.duration)}
          </Row>
        )}
        <Row i={Orbit} label="Inclination">
          {num(m.inclination / rad, 1)}°
        </Row>
      </div>
      {Number.isFinite(gap) && (
        <div class="periodGap">
          {gap <= 0.01 ? 'In sync' : 'Period difference'} · {num(gap * 100, 2)}%
        </div>
      )}
      {object.owned && (
        <B class="primary wide" i={Rocket} a={'take-' + object.id}>
          Fly this craft
        </B>
      )}
      <B a={'inspect-' + object.b.id} i={Globe2} class="wide soft">
        View {object.b.name}
      </B>
    </>
  )
}
export function Chart({ s, editNode }: { s: AppState; editNode: EditNode }) {
  const f = s.f,
    b = s.bodies[s.selected],
    parent = b.parent ? s.bodies[b.parent] : null
  const objects = mapObjects(s, mapTime(s))
  const object = objects.find((o) => o.id === s.objectId)
  const pair = object?.owned && object.mode === 'coast' && f?.b === object.b && canPlan(f) && !f.node
  const plan = f && !object && b.id !== 0 && (planTransfer(f, b) || routeEstimate(f, b)),
    m = f && measure(f)
  return (
    <>
      {f?.node && s.editingNode ? (
        <Maneuver f={f} edit={editNode} coached={s.pilot === 'coach'} />
      ) : (
        <div class={'panel mapInfo ' + (s.worldData ? 'showData ' : '') + (s.minimap ? 'folded' : '')}>
          <B
            a="inspector"
            i={s.minimap ? PanelLeftOpen : PanelLeftClose}
            class="inspector"
            label={s.minimap ? 'Show world inspector' : 'Hide world inspector'}
            aria-expanded={!s.minimap}
          >
            {s.minimap ? (object?.name ?? b.name) : null}
          </B>
          <div class="title">
            <h2>System map</h2>
            <B a="closeMap" i={X} label="Close map" />
          </div>
          <select aria-label="Focus world or vehicle" id="world" value={object?.id ?? b.id}>
            {f && <option value="active">{s.name} · Active vehicle</option>}
            {s.fleet?.peers.length > 0 && (
              <optgroup label="Live pilots">
                {s.fleet.peers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} · {o.b.name}
                  </option>
                ))}
              </optgroup>
            )}
            {!!s.owned?.length && (
              <optgroup label="My fleet">
                {s.owned.map((o) => (
                  <option value={o.id}>
                    #{o.number} · {o.name} · {o.b.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Worlds">
              {s.bodies.map((p) => (
                <option value={p.id}>
                  {p.name}
                  {p.parent ? ' · ' + s.bodies[p.parent].name : ''}
                </option>
              ))}
            </optgroup>
            <optgroup label="Orbital traffic">
              {objects
                .filter((o) => !o.owned && o.id !== 'active' && o.kind !== 'pilot')
                .map((o) => (
                  <option value={o.id}>
                    {o.name} · {o.b.name}
                  </option>
                ))}
            </optgroup>
          </select>
          {object ? (
            <ObjectInfo object={object} flight={s.fleet?.sharing ? f : null} />
          ) : (
            <>
              <div class="planetInfo">
                <img src={planetImage(b)} alt="" />
                <div>
                  <h1>{b.name}</h1>
                  <small>{b.terrain}</small>
                </div>
              </div>
              <B
                a="worldData"
                class="worldData"
                i={s.worldData ? ChevronUp : ChevronDown}
                aria-expanded={!!s.worldData}
              >
                World data
              </B>
              <section>
                <Row i={Globe2} label="Radius">
                  {dist(b.R)}
                </Row>
                <Row i={MoveUp} label="Gravity">
                  {num(b.gravity / 9.80665, 2)} g
                </Row>
                <Row i={Wind} label="Atmosphere">
                  {b.H ? dist(b.H) : 'None'}
                </Row>
                <Row i={Orbit} label={parent ? 'Orbits' : b.id ? 'Moons' : 'Planets'}>
                  {parent?.name ?? b.children.length}
                </Row>
              </section>
              {b.id !== 0 && <WorldClock s={s} b={b} />}
              {b.id !== 0 && b.id !== 4 && (
                <B a="ground" class="groundView" i={MapPin}>
                  {f?.b.id === b.id && canPlan(f) ? 'Show ground track' : 'Locate launch site'}
                </B>
              )}
              <div class="moons">
                {(parent || b).children.map((a) => (
                  <B a={'inspect-' + a.id} class={'soft ' + (a === b ? 'on' : '')}>
                    {a.name}
                  </B>
                ))}
              </div>
            </>
          )}
          <div class="trackingBar">
            <B
              a="follow"
              i={s.following !== null ? Lock : LockOpen}
              aria-pressed={s.following !== null}
              label={s.following !== null ? 'Release camera lock' : 'Follow selection'}
            >
              {s.following !== null ? 'Following' : 'Follow'}
            </B>
            <B a="traffic" i={Satellite} aria-pressed={s.showTraffic} label="Show orbital traffic">
              Traffic
            </B>
          </div>
          {pair && (
            <B a={'visit-' + object.id} class="primary wide" i={Navigation}>
              {canExchange(
                f,
                s.owned.find((ship) => ship.id === object.id),
              )
                ? 'Transfer fuel'
                : 'Rendezvous'}{' '}
              · {dist(separation(f, object.state).range)}
            </B>
          )}
          {f && canPlan(f) && !pair && (
            <B a="maneuver" i={Diamond} class="wide soft planButton">
              {f.node ? (f.node.armed ? 'Burn in progress' : 'Edit maneuver') : 'Add maneuver'}
            </B>
          )}
          {plan && (
            <B a="transfer" class="primary wide" i={Orbit}>
              Transfer to {b.name}
            </B>
          )}
          {f?.transfer && (
            <>
              <p id="progress">{transferStatus(f)}</p>
              <B a="abort" class="soft wide">
                Stop guidance
              </B>
            </>
          )}
          {f ? (
            <B a="track" class={pair || plan || f.transfer ? 'soft wide' : 'primary wide'} i={Navigation}>
              Track vehicle
            </B>
          ) : (
            !object &&
            b.id !== 0 && (
              <B a="site" class="primary wide" i={MapPin} disabled={b.id === 4}>
                {b.id === 4
                  ? 'No solid surface'
                  : b.id === s.site
                    ? 'Return to pad'
                    : 'Launch from ' + b.name}
              </B>
            )
          )}
          {s.fleet && <Fleet fleet={s.fleet} selected={s.objectId} />}
        </div>
      )}
      <div class="mapTools group">
        <B a="system" i={Orbit} label="Solar system">
          Solar system
        </B>
        <B a="near" i={Globe2} label="Planet view">
          Planet view
        </B>
        <B a="surface" i={Focus} label="Frame selected object" />
        <B
          a="grid"
          i={Grid2x2}
          label="Geographic grid, launch sites and ground track"
          aria-pressed={s.grid}
        />
        <B a="orientSol" i={Sun} label="Look toward Sol" class="sunMap">
          Sol
        </B>
        <B a="north" i={Compass} label="Reset map to top down" />
      </div>
      <div class="mapZoom">
        <Zoom s={s} map />
      </div>
      {f && m ? (
        <>
          <Clock s={s} />
          <div class="mapFlight group" id="orbital">
            Ap {dist(m.ap)} · Pe {periapsis(m)} · {num(m.inclination / rad, 1)}°
          </div>
        </>
      ) : (
        <PreviewClock s={s} />
      )}
    </>
  )
}
