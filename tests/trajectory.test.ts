import test from 'node:test'
import assert from 'node:assert/strict'
import { registry } from '../src/fleet/registry.ts'
import { createSession, type Session } from '../src/flight/session.ts'
import { planRoute } from '../src/flight/routes.ts'
import { measure, position, start, system, type OrbitalState } from '../src/flight/sim.ts'
import { coastPeaks, conicAt, nextCoastEvent } from '../src/flight/trajectory.ts'
import { design } from '../src/vehicle/parts.ts'
import { required } from '../src/required.ts'

const bodies = system()
const terra = bodies[2]
// Launch from the low point with a given speed, as a fraction of circular.
function path(angle: number, speed: number, tilt = 0): OrbitalState {
  const r = terra.R + 200000
  const v = Math.sqrt(terra.mu / r) * speed
  const s = Math.sin(angle),
    c = Math.cos(angle)
  return {
    b: terra,
    x: s * r,
    y: c * r,
    z: 0,
    vx: v * c * Math.cos(tilt),
    vy: -v * s * Math.cos(tilt),
    vz: v * Math.sin(tilt),
  }
}
const apart = (a: OrbitalState, b: OrbitalState) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function orbiting(speed = 1, tilt = 0, t = 0): Session {
  const s = createSession()
  const f = (s.state.f = start(s.state.bodies, 2, design(), false))
  const { b: _, ...at } = path(0, speed, tilt)
  Object.assign(f, at, { t, throttle: 0, orbit: true, achieved: true, align: true, pitch: Math.PI / 2 })
  s.state.warp = 1000
  return s
}
function park(s: Session, elapsed: number, frame: number) {
  const data = new Map<string, string>()
  const world = registry({
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  })
  world.begin('Parked', s)
  const { id } = required(world.active)
  world.park(s)
  const observer = orbiting()
  world.begin('Observer', observer)
  const clock = required(observer.state.f)
  for (let t = 0; t < elapsed;) {
    t = Math.min(elapsed, t + frame)
    clock.t = t
    world.tick(clock)
  }
  world.park(observer)
  return required(world.take(id)).flight
}

await test('bound and escaping paths return to where they started', () => {
  for (const speed of [0.95, 1, 1.3, 1.41, Math.SQRT2, 1.42, 1.9])
    for (const dt of [1, 900, 40000, 900000]) {
      const f = path(1.1, speed, 0.3)
      assert.ok(apart(conicAt(conicAt(f, dt), -dt), f) < 0.01, `speed ${speed}, ${dt} s`)
    }
})

await test('the first sphere crossing matches a dense search, including inclined near misses', () => {
  let met = 0
  for (let i = 0; i < 80; i++) {
    const f = path(i * 0.7, 1.33 + (i % 9) * 0.008, i % 3 ? 0 : 0.12)
    const t = i * 3331
    const event = nextCoastEvent(f, t, 60000)
    let found = Infinity
    for (let wait = 0; wait <= 60000 && found === Infinity; wait += 4) {
      const p = conicAt(f, wait)
      if (Math.hypot(p.x, p.y, p.z) > terra.soi) found = wait
      for (const child of terra.children) {
        const q = position(child, t + wait)
        if (Math.hypot(p.x - q.x, p.y - q.y, p.z) < child.soi) found = wait
      }
    }
    if (event.kind === 'none') assert.equal(found, Infinity)
    else {
      met++
      // A shorter graze than the search step shows up only in the solver.
      if (found < Infinity) assert.ok(found - event.wait >= -1e-6 && found - event.wait <= 4)
    }
  }
  assert.ok(met > 10)
})

await test('a coast reports the high point and top speed it passed between its ends', () => {
  const f = path(0, 1.2)
  const m = measure(f)
  const lap = 2 * Math.PI * Math.sqrt(((m.ap + m.pe) / 2 + terra.R) ** 3 / terra.mu)
  assert.ok(coastPeaks(f, lap * 0.1).alt < m.ap - 1000)
  assert.ok(Math.abs(coastPeaks(f, lap * 0.6).alt - m.ap) < 1)
  const descending = conicAt(f, lap * 0.7)
  assert.ok(Math.abs(coastPeaks(descending, lap * 0.5).speed - m.v) < 0.001)
})

await test('frame timing cannot change a parked flight', () => {
  for (let i = 0; i < 6; i++) {
    const ship = () => orbiting(1.335 + i * 0.004, 0, i * 977)
    const once = park(ship(), 150000, Infinity)
    assert.deepEqual(park(ship(), 150000, 83.3), once)
    assert.deepEqual(park(ship(), 150000, 6.1), once)
  }
})

await test('guided transfers leave eccentric parking orbits and match a flown trip', () => {
  for (const speed of [1, 1.05, 1.15]) {
    const flown = orbiting(speed)
    const left = orbiting(speed)
    for (const s of [flown, left]) assert.ok(s.dispatch({ type: 'transfer', value: 6 }))
    const f = required(flown.state.f)
    for (let i = 0; i < 60000 && f.transfer; i++) flown.tick()
    assert.equal(f.b.id, 6, `${speed}: ${f.phase}`)
    // Compare just after the last burn, not on its exact instant.
    const parked = park(left, f.t + 10, Infinity)
    const later = conicAt(f, 10)
    assert.equal(parked.body, 6)
    assert.equal(parked.transfer, null)
    assert.ok(parked.orbit)
    assert.ok(Math.hypot(parked.x - later.x, parked.y - later.y) < 100, `${speed}`)
    const fuel = (stages: { fuel: number }[]) => stages.reduce((n, s) => n + s.fuel, 0)
    assert.ok(Math.abs(fuel(parked.stages) - fuel(f.stages)) < 0.01)
  }
})

await test('a moon across the first departure only delays an interplanetary route', () => {
  const s = createSession({ rotation: true })
  const f = start(s.state.bodies, 2, design(), false)
  Object.assign(f, { ...path(0, 1), b: f.b, throttle: 0, orbit: true })
  for (let i = 0; i < 40; i++) {
    f.t = i * 173117
    assert.ok(planRoute(f, s.state.bodies[3]), `Ares at ${f.t}`)
  }
})
