import { createSession } from '../session.js'
import { design } from '../parts.js'
import { station } from '../docking.js'
import { start } from '../sim.js'
import { rotateLanded } from '../rotation.js'
import { epochs } from '../ephemeris.js'

// The station shuttle and the surface return module have their own tanks.
// Their crew cabin and engines are the stock orbital stage.
export function handoff(index, result, paint) {
  if (result.checkpoint) return result.checkpoint
  const level = Math.floor(index / 3)
  const surface = result.touchdown
  const session = createSession({ rotation: true, offset: epochs.noon })
  const f = start(session.state.bodies, surface ? 6 + level : 2, design({ paint }), false)
  session.state.f = f
  f.origin = 2
  f.achieved = true
  f.throttle = 0
  f.thrust = 0
  f.stages = f.stages.slice(-1)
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
    Object.assign(f, {
      x: p.x + dx,
      y: p.y + dy,
      vx: p.vx + p.rate * dy,
      vy: p.vy - p.rate * dx,
      pitch: Math.PI / 2,
      phase: 'Docked',
      orbit: true,
      docked: true,
      dock: { offset: { x: dx, y: dy, z: 0, a: p.a } },
      stationFuel: 7000,
    })
    tank.fuel *= 0.54 + (0.2 * result.score) / 100
  }
  return session.snapshot()
}
