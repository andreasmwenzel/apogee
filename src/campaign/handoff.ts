import { balance } from '../flight/pipe-flow.ts'
import { bindStructure } from '../flight/structure.ts'
import { required } from '../required.ts'
import type { Design } from '../vehicle/parts.ts'
import type { Checkpoint } from '../flight/session-state.ts'
import type { Landing } from './types.ts'
import { createSession } from '../flight/session.ts'
import { station } from '../flight/docking.ts'
import { start } from '../flight/sim.ts'
import { rotateLanded } from '../flight/rotation.ts'
import { epochs } from '../world/ephemeris.ts'

// Training continues with the player’s own upper stage.
export function handoff(
  index: number,
  result: { score: number; checkpoint?: Checkpoint; touchdown?: Landing },
  config: Design,
) {
  if (result.checkpoint) return { ...result.checkpoint, flight: required(result.checkpoint.flight) }
  const level = Math.floor(index / 3)
  const surface = result.touchdown
  const session = createSession({ rotation: true, offset: epochs.noon })
  const f = start(session.state.bodies, surface ? 6 + level : 2, config, false)
  session.state.f = f
  f.origin = 2
  f.achieved = true
  f.throttle = 0
  f.thrust = 0
  f.stages = f.stages.slice(-1)
  bindStructure(f)
  const tank = f.stages[0]
  if (surface) {
    const { x, vx, vy, remaining, time } = surface
    f.t = time
    f.visited = [f.b.id]
    f.gear = f.landed = true
    f.phase = 'Landed'
    f.touchdown = { body: f.b.id, t: time, speed: Math.hypot(vx, vy), vertical: vy }
    f.x = x
    f.y = Math.sqrt(f.b.R ** 2 - x ** 2)
    rotateLanded(f, time)
    tank.fuel *= 0.78 + 0.22 * remaining
    balance(tank)
    f.survey = {
      x: [8, -6, 7][level],
      z: [-5, -7, 8][level],
      material: ['Basalt', 'Volcanic glass', 'Ice core'][level],
      site: f.b.id,
      score: result.score,
    }
    session.dispatch({ type: 'eva' })
  } else {
    const p = station(f)
    const dx = -14 * Math.cos(p.a),
      dy = 14 * Math.sin(p.a)
    f.x = p.x + dx
    f.y = p.y + dy
    f.vx = p.vx + p.rate * dy
    f.vy = p.vy - p.rate * dx
    f.pitch = Math.PI / 2
    f.phase = 'Docked'
    f.orbit = f.docked = true
    f.dock = { offset: { x: dx, y: dy, z: 0, a: p.a } }
    f.stationFuel = 7000
    tank.fuel *= 0.54 + (0.2 * result.score) / 100
    balance(tank)
  }
  const checkpoint = session.snapshot()
  return { ...checkpoint, flight: required(checkpoint.flight) }
}
