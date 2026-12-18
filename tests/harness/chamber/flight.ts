import { createSession } from '../../../src/flight/session.ts'
import { start } from '../../../src/flight/sim.ts'
import { design } from '../../../src/vehicle/parts.ts'

// Same three axial parts as the chamber's lander. Drop from one metre
// above the launch meridian in the rotating surface frame.
export function descent(site: number, drift: number, down = 2, fill = 20) {
  const s = createSession()
  const f = start(s.state.bodies, site, design({ boost: 0, fins: 0, upper: null, engine: 0, tank: 3 }))
  f.stages[0].fuel = (f.stages[0].full * fill) / 100
  f.y = f.b.R + 1
  f.vx = -f.b.wz * f.y + drift
  f.vy = -down
  f.vz = 0
  f.gear = true
  f.throttle = 0
  s.state.f = f
  return s
}
