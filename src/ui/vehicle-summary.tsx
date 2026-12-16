import type { AppState } from '../app/profile.ts'
import { parachute, problem } from '../vehicle/assembly.ts'
import { Pencil, Gauge, Layers, Weight, Flame, MoveUp } from 'lucide'
import { B, Row, num } from './components.tsx'
import type { draftPerformance } from '../flight/propulsion.ts'

export function VehicleSummary({
  s,
  stats,
  build = false,
}: {
  s: AppState
  stats: ReturnType<typeof draftPerformance>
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
