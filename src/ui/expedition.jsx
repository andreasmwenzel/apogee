/** @jsxImportSource preact */
import { Footprints, FlaskConical, Rocket, Flag, ShieldCheck, Globe2, Save, Thermometer, Gauge } from 'lucide'
import { B, Icon, num, dist, time, Zoom } from './components.jsx'
import { Clock } from './flight.jsx'
import { canReturn, canLand, canRecover, canDeployGear } from '../expedition.js'

export function FlightActions({ f }) {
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
      {canLand(f) && (
        <B a="land" i={Flag} class="primary wide">
          Land on {f.b.name}
        </B>
      )}
      {canReturn(f) && (
        <B a="return" class="soft wide" i={Globe2}>
          {f.b.id === 2 ? 'Deorbit & recover' : 'Return to Terra'}
        </B>
      )}
    </>
  )
}
export function Surface({ s }) {
  const f = s.f,
    crew = ![1, 3, 6].includes(f.config.pod)
  return (
    <>
      <Clock s={s} />
      <div class="panel surfaceLog">
        <div class="status">
          <i />
          {f.capsule ? 'Recovery zone' : f.eva ? 'Surface EVA' : 'Touchdown'}
        </div>
        <h2>{f.b.name}</h2>
        <p>{f.eva ? 'Explore with WASD or the arrow keys.' : f.b.terrain}</p>
        <div class="summaryLine">
          <small>{f.eva ? 'From lander' : 'Landing speed'}</small>
          <b>{f.eva ? dist(Math.hypot(f.walk.x, f.walk.z)) : num(f.touchdown.speed, 2) + ' m/s'}</b>
        </div>
        <div class="summaryLine">
          <small>Mission time</small>
          <b>{time(f.t)}</b>
        </div>
        <div class="summaryLine">
          <small>Samples</small>
          <b>{f.samples.length}</b>
        </div>
        <B a="program" class="soft wide" i={Save}>
          Mission control
        </B>
      </div>
      <div class="surfaceActions group">
        {!f.capsule && crew && (
          <B a="eva" class="soft" i={Footprints}>
            {f.eva ? 'Board' : 'Start EVA'}
          </B>
        )}
        {f.eva ? (
          <B a="sample" i={FlaskConical} class="primary" disabled={f.samples.includes(f.b.id)}>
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
