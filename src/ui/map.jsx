/** @jsxImportSource preact */
import { WorldClock, PreviewClock } from './light.jsx'
import { Grid2x2, Sun, ChevronDown, ChevronUp, PanelLeftClose, PanelLeftOpen } from 'lucide'
import { Maneuver } from './maneuver.jsx'
import { routeEstimate } from '../routes.js'
import { canPlan } from '../maneuvers.js'
import { Diamond, Orbit, Globe2, MoveUp, Wind, X, MapPin, Navigation, Compass, Focus } from 'lucide'
import { planTransfer, measure, rad } from '../sim.js'
import { Clock, transferStatus } from './flight.jsx'
import { periapsis, B, Row, Zoom, dist, num } from './components.jsx'
import { planetImage } from './hangar.jsx'
export function Chart({ s, editNode }) {
  const f = s.f,
    b = s.bodies[s.selected],
    parent = b.parent ? s.bodies[b.parent] : null
  const plan = f && (planTransfer(f, b) || routeEstimate(f, b)),
    m = f && measure(f)
  return (
    <>
      {f?.node && s.editingNode ? (
        <Maneuver f={f} edit={editNode} />
      ) : (
        <div class={'panel mapInfo ' + (s.worldData ? 'showData ' : '') + (s.minimap ? 'folded' : '')}>
          <B
            a="inspector"
            i={s.minimap ? PanelLeftOpen : PanelLeftClose}
            class="inspector"
            label={s.minimap ? 'Show world inspector' : 'Hide world inspector'}
            aria-expanded={!s.minimap}
          >
            {s.minimap ? b.name : null}
          </B>
          <div class="title">
            <h2>System map</h2>
            <B a="closeMap" i={X} label="Close map" />
          </div>
          <select aria-label="Inspect world" id="world" value={b.id}>
            {s.bodies.slice(1).map((p) => (
              <option value={p.id}>
                {p.name}
                {p.parent ? ' · ' + s.bodies[p.parent].name : ''}
              </option>
            ))}
          </select>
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
            <Row i={Orbit} label={parent ? 'Orbits' : 'Moons'}>
              {parent?.name ?? b.children.length}
            </Row>
          </section>
          <WorldClock s={s} b={b} />
          {b.id !== 4 && (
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
          {canPlan(f) && (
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
            <B a="track" class={plan || f.transfer ? 'soft wide' : 'primary wide'} i={Navigation}>
              Track vehicle
            </B>
          ) : (
            <B a="site" class="primary wide" i={MapPin} disabled={b.id === 4}>
              {b.id === 4 ? 'No solid surface' : b.id === s.site ? 'Return to pad' : 'Launch from ' + b.name}
            </B>
          )}
        </div>
      )}
      <div class="mapTools group">
        <B a="system" i={Orbit} label="Solar system">
          Solar system
        </B>
        <B a="near" i={Globe2} label="Planet view">
          Planet view
        </B>
        <B a="surface" i={Focus} label="Focus on selected world" />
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
      {f ? (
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
