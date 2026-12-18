import type { Design } from '../../src/vehicle/parts.ts'
import assert from 'node:assert/strict'
import { createSession } from '../../src/flight/session.ts'
import { defaults, measure, start } from '../../src/flight/sim.ts'
import { epochs } from '../../src/world/ephemeris.ts'

export function parkingOrbit(config: Design = defaults) {
  const session = createSession({ offset: epochs.dawn })
  const f = start(session.state.bodies, 2, config)
  session.state.f = f
  Object.assign(f, { y: f.b.R + 67200, throttle: 0, pitch: Math.PI / 2 })
  f.vx = measure(f).circular
  session.tick()
  assert.ok(f.orbit)
  return session
}

export function lunarDescent(config: Design = defaults) {
  const session = createSession()
  const f = start(session.state.bodies, 6, config)
  session.state.f = f
  Object.assign(f, { y: f.y + 0.1, vy: -0.5, throttle: 0 })
  assert.ok(session.dispatch({ type: 'gear' }))
  return session
}
