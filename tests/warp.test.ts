import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { measure, start, step, type Flight } from '../src/flight/sim.ts'
import { coast } from '../src/flight/kepler.ts'
import { design, install, parts } from '../src/vehicle/parts.ts'
import { nextWarp, railsLimit, railsRates, horizon } from '../src/flight/warp.ts'
import { fixedPosition, relative } from '../src/flight/rotation.ts'
import { epochs, launchSite, sunlight } from '../src/world/ephemeris.ts'
import { wrap } from '../src/flight/orbital-math.ts'
import { replaySnapshot } from '../src/fleet/registry.ts'
import { required } from '../src/required.ts'
import { nearestTime, presetOffset } from '../src/ui/light/model.ts'

const near = (a: number, b: number, tolerance: number) =>
  assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b + ' ± ' + tolerance)

// A coasting ship around Terra at the given altitude and speed ratio.
function orbiting(altitude: number, speed = 1, config = design()) {
  const session = createSession()
  const f = start(session.state.bodies, 2, config, false)
  session.state.f = f
  Object.assign(f, { throttle: 0, x: 0, y: f.b.R + altitude, z: 0, vy: 0, vz: 0 })
  f.vx = measure(f).circular * speed
  const send = (type: string, value?: unknown) => session.dispatch({ type, value })
  return { session, f, send }
}
const energy = (f: Flight) => {
  const m = measure(f)
  return (m.v * m.v) / 2 - f.b.mu / m.r
}

await test('up and down stay in the current mode and prefer rails from real time', () => {
  assert.equal(nextWarp(1, 'up', 100_000, true), 5)
  assert.equal(nextWarp(5, 'up', 100_000, true), 10)
  assert.equal(nextWarp(100, 'up', 100, true), 100)
  assert.equal(nextWarp(1, 'up', 1, true), 2)
  assert.equal(nextWarp(4, 'up', 100_000, true), 4)
  assert.equal(nextWarp(2, 'down', 100_000, true), 1)
  assert.equal(nextWarp(1, 'physicsUp', 100_000, true), 2)
  assert.equal(nextWarp(1000, 'physicsUp', 100_000, true), 1000)
  assert.equal(nextWarp(1000, 'physicsDown', 100_000, true), 1)
  assert.equal(nextWarp(37, 'up', 100_000, true), 50)
  assert.equal(nextWarp(37, 'down', 100_000, true), 10)
  // Without a powered flight only the rails list applies.
  assert.equal(nextWarp(1, 'physicsUp', 100_000, false), 1)
  assert.equal(nextWarp(100_000, undefined, 100_000, false), 1)
  assert.equal(nextWarp(7, 7, 100_000, true), 1)
})

await test('rails rates rise with altitude and are open on the ground and before launch', () => {
  assert.equal(railsLimit(null), 100_000)
  assert.equal(railsLimit(orbiting(30_000).f), 1)
  assert.equal(railsLimit(orbiting(60_000).f), 50)
  assert.equal(railsLimit(orbiting(150_000).f), 100)
  assert.equal(railsLimit(orbiting(300_000).f), 1000)
  assert.equal(railsLimit(orbiting(4e6).f), 100_000)
  const { f } = orbiting(60_000)
  f.landed = true
  assert.equal(railsLimit(f), 100_000)
  f.eva = true
  assert.equal(railsLimit(f), 1)
})

await test('physics warp repeats the real time step exactly, under power and in air', () => {
  const run = (warp: number, frames: number) => {
    const session = createSession()
    assert.ok(session.dispatch({ type: 'launch', value: { site: 2, config: design() } }))
    const f = required(session.state.f)
    assert.equal(f.throttle, 1)
    for (let i = 0; i < 30; i++) session.tick()
    session.state.warp = warp
    for (let i = 0; i < frames; i++) session.tick()
    return f
  }
  const real = run(1, 480),
    fast = run(4, 120)
  assert.ok(measure(real).alt > 100)
  assert.equal(fast.t, real.t)
  assert.deepEqual([fast.x, fast.y, fast.z, fast.vx, fast.vy], [real.x, real.y, real.z, real.vx, real.vy])
})

await test('player warp under thrust falls back to real time but physics warp survives', () => {
  const { session, f, send } = orbiting(200_000)
  assert.ok(send('warp', 'up'))
  assert.equal(session.state.warp, 5)
  f.throttle = 1
  session.tick()
  assert.equal(session.state.warp, 1)
  assert.ok(send('warp', 'up'))
  assert.ok(send('warp', 'physicsUp'))
  assert.ok(send('warp', 'physicsUp'))
  assert.equal(session.state.warp, 4)
  for (let i = 0; i < 10; i++) session.tick()
  assert.equal(session.state.warp, 4)
})

await test('rails steps down as a ship falls toward the atmosphere', () => {
  const { session, f } = orbiting(400_000, 0.83)
  session.state.warp = 1000
  let lowest = Infinity
  for (let i = 0; i < 6000 && session.state.warp > 1; i++) {
    const limit = railsLimit(f)
    session.tick()
    lowest = Math.min(lowest, measure(f).alt)
    assert.ok(session.state.warp <= limit)
  }
  assert.equal(session.state.warp, 1)
  assert.ok(lowest > f.b.H, 'rails never entered the atmosphere: ' + lowest)
})

await test('a high orbit at 100k keeps its energy and stays on the conic', () => {
  const { session, f } = orbiting(3e6, 1.05)
  const before = energy(f),
    { pe, ap } = measure(f)
  session.state.warp = 100_000
  const frames = 600
  for (let i = 0; i < frames; i++) session.tick()
  near(f.t, (frames * 100_000) / 60, 1e-3)
  near(energy(f), before, Math.abs(before) * 1e-9)
  near(measure(f).pe, pe, 1)
  near(measure(f).ap, ap, 1)
})

await test('long rails steps stop at moon spheres and match a fine integration', () => {
  // A transfer ellipse that reaches Selene's orbit.
  const build = () => {
    const ship = orbiting(400_000)
    const { f } = ship
    const selene = f.bodies[6]
    const r = f.b.R + 400_000,
      to = selene.D
    f.vx = Math.sqrt(f.b.mu * (2 / r - 2 / (r + to)))
    return ship
  }
  const fine = build().f
  while (fine.b.id === 2 && fine.t < 3e5) step(fine, 0.5)
  const { session, f } = build()
  session.state.warp = 1000
  let frames = 0
  while (f.b.id === 2 && f.t < 3e5) {
    session.tick()
    frames++
  }
  assert.equal(fine.b.id, 6, 'the reference reaches Selene')
  assert.equal(f.b.id, 6, 'warp reaches Selene')
  near(f.t, fine.t, 1)
  near(measure(f).pe, measure(fine).pe, 2000)
  assert.ok(frames < (fine.t * 60) / 1000 + 2)
})

await test('the horizon keeps every long step outside the boundaries', () => {
  const { f } = orbiting(100_000)
  const r = f.b.R + 100_000
  f.vx = Math.sqrt(f.b.mu * (2 / r - 2 / (r + f.bodies[6].D)))
  for (let i = 0; i < 400 && f.b.id === 2; i++) {
    const m = measure(f)
    const h = horizon(f, m)
    if (h < 0.5) {
      step(f, 0.5)
      continue
    }
    coast(f, m, h)
    f.t += h
    const p = f.bodies[6]
    const a = p.phase + p.rate * f.t
    const gap = Math.hypot(f.x - Math.sin(a) * p.D, f.y - Math.cos(a) * p.D, f.z)
    assert.ok(gap >= p.soi - 1, 'stayed outside Selene: ' + gap)
  }
})

await test('universal coast matches fine integration on an escape path', () => {
  const { f } = orbiting(500_000, 1.6)
  assert.ok(!Number.isFinite(measure(f).ap))
  const fine = { ...f }
  for (let i = 0; i < 4000 * 20; i++) {
    const m = measure(fine)
    const k = fine.b.mu / m.r ** 3
    fine.vx -= k * fine.x * 0.025
    fine.vy -= k * fine.y * 0.025
    fine.vz -= k * fine.z * 0.025
    fine.x += fine.vx * 0.05
    fine.y += fine.vy * 0.05
    fine.z += fine.vz * 0.05
    const n = measure(fine)
    const k2 = fine.b.mu / n.r ** 3
    fine.vx -= k2 * fine.x * 0.025
    fine.vy -= k2 * fine.y * 0.025
    fine.vz -= k2 * fine.z * 0.025
  }
  coast(f, measure(f), 4000)
  near(Math.hypot(f.x - fine.x, f.y - fine.y, f.z - fine.z), 0, 50)
  near(Math.hypot(f.vx - fine.vx, f.vy - fine.vy), 0, 0.05)
})

await test('rails stay on an escape path that would pass through the planet', () => {
  // A steep climb above escape speed has its periapsis underground.
  for (const [ratio, tilt] of [
    [1.05, 0.05],
    [1.2, 0.02],
    [1.5, 0.01],
  ]) {
    const { session, f, send } = orbiting(300_000)
    const r = f.b.R + 300_000,
      v = Math.sqrt((2 * f.b.mu) / r) * ratio
    Object.assign(f, { vx: v * Math.sin(tilt), vy: v * Math.cos(tilt), vz: 0 })
    assert.ok(measure(f).pe < 0)
    const fine = { ...f }
    for (let i = 0; i < 6; i++) send('warp', 'up')
    assert.equal(session.state.warp, 1000)
    for (let i = 0; i < 20 && f.b.id === 2; i++) session.tick()
    const used = f.t - fine.t
    assert.ok(used > 60)
    coast(fine, measure(fine), used)
    assert.ok(Number.isFinite(f.x) && f.b.id === 2)
    near(Math.hypot(f.x - fine.x, f.y - fine.y, f.z - fine.z), 0, 1)
  }
})

await test('rails stop at a tracked node and trim ramps the throttle at any physics rate', () => {
  const { session, f, send } = orbiting(400_000)
  f.node = { at: 300, prograde: 20, normal: 0, radial: 0, tracking: true }
  for (let i = 0; i < 5; i++) send('warp', 'up')
  assert.equal(session.state.warp, 1000)
  for (let i = 0; i < 40 && session.state.warp > 1; i++) session.tick()
  assert.ok(f.manualBurn && !f.node)
  near(f.t, 300, 1e-6)
  const trimmed = (warp: number, ticks: number) => {
    const s = createSession()
    assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: design() } }))
    const flight = required(s.state.f)
    s.state.warp = warp
    s.state.trim = -1
    for (let i = 0; i < ticks; i++) s.tick()
    return flight
  }
  const real = trimmed(1, 80),
    fast = trimmed(4, 20)
  assert.equal(fast.throttle, real.throttle)
  assert.deepEqual([fast.x, fast.y, fast.vx, fast.vy], [real.x, real.y, real.vx, real.vy])
})

await test('a landed ship and the pad turn with their world at any rails rate', () => {
  const { session, f, send } = orbiting(0)
  Object.assign(f, { landed: true, x: 0, y: f.b.R, z: 0 })
  for (const _ of railsRates.slice(1)) assert.ok(send('warp', 'up'))
  assert.equal(session.state.warp, 100_000)
  session.tick()
  near(f.t, 100_000 / 60, 1e-9)
  near(Math.hypot(f.x, f.y, f.z), f.b.R, 1e-6)
  const pad = createSession()
  assert.ok(pad.dispatch({ type: 'warp', value: 'up' }))
  assert.equal(pad.state.warp, 5)
  assert.ok(!pad.dispatch({ type: 'warp', value: 'sideways' }))
})

await test('the pad keeps turning across sessions and every Terra launch starts in the system plane', () => {
  const warped = createSession({ epoch: 1000 })
  const terra = warped.state.bodies[2]
  const later = createSession({ epoch: 1000 + 12_345 })
  const site = launchSite(terra, 12_345)
  const rebased = launchSite(later.state.bodies[2], 0)
  near(Math.hypot(site.x - rebased.x, site.y - rebased.y, site.z - rebased.z), 0, 1e-6)
  for (const epoch of [0, 3600, 20_000, 1e7]) {
    const session = createSession({ epoch })
    const f = start(session.state.bodies, 2, design(), false)
    const pad = launchSite(f.b, 0)
    near(Math.hypot(f.x - pad.x, f.y - pad.y, f.z - pad.z), 0, 1e-6)
    near(f.z, 0, 1e-9)
    near(f.vz, 0, 1e-12)
    near(relative(f).v, 0, 1e-9)
    near(fixedPosition(f).y, f.b.R, 1e-6)
  }
})

await test('a landed ship replayed into a later sky stays on the same ground', () => {
  const session = createSession({ epoch: 500 })
  const f = start(session.state.bodies, 2, design(), false)
  session.state.f = f
  f.landed = true
  for (let i = 0; i < 600; i++) session.tick()
  const before = fixedPosition(f)
  const replay = replaySnapshot(session.snapshot(), 500 + f.t + 86_400 * 3.3)
  const restored = required(createSession({ checkpoint: replay }).state.f)
  const after = fixedPosition(restored)
  near(Math.hypot(before.x - after.x, before.y - after.y, before.z - after.z), 0, 1e-6)
  near(relative(restored).v, 0, 1e-9)
})

await test('an offline time-of-day preset sets the hour at the pad at any system time', () => {
  const hour = (offset: number, clock: number) => {
    const session = createSession({ offset, epoch: clock })
    const terra = session.state.bodies[2]
    const pad = launchSite(terra, 0)
    const sun = sunlight(session.state.bodies, terra, 0, pad)
    return Math.atan2(sun.x * pad.y - sun.y * pad.x, sun.x * pad.x + sun.y * pad.y)
  }
  const terra = createSession().state.bodies[2]
  for (const key of ['dawn', 'noon', 'dusk', 'night'] as const)
    for (const clock of [0, 7777, 1e6]) {
      near(Math.abs(wrap(hour(presetOffset(terra, key, clock), clock) - hour(epochs[key], 0))), 0, 1e-6)
      assert.equal(nearestTime(terra, presetOffset(terra, key, clock), clock)[0], key)
    }
})

await test('a hot ship keeps cooling on rails and an overdue node needs no zero-length step', () => {
  const { session, f, send } = orbiting(400_000)
  f.temperature = 900
  for (let i = 0; i < 5; i++) send('warp', 'up')
  assert.equal(session.state.warp, 1000)
  for (let i = 0; i < 6; i++) session.tick()
  assert.ok(!f.end, f.end)
  // Ordinary coasting over the same 100 s cools by nearly the same amount.
  const fine = orbiting(400_000)
  fine.f.temperature = 900
  fine.session.state.warp = 4
  for (let i = 0; i < 1500; i++) fine.session.tick()
  near(fine.f.t, f.t, 1e-6)
  assert.ok(f.temperature < 850)
  near(f.temperature, fine.f.temperature, 5)
  const late = orbiting(400_000)
  late.f.t = 50
  late.f.node = { at: 10, prograde: 20, normal: 0, radial: 0, tracking: true }
  late.session.tick()
  // The due node is resolved instead of waiting at its past time.
  assert.ok(!late.f.node || late.f.node.at > late.f.t)
  assert.ok(Number.isFinite(late.f.gLoad) && Number.isFinite(late.f.peakG))
})

await test('rails charging sees the eclipse that ordinary coasting sees', () => {
  const solar = required(parts.utility.find((p) => p.id === 'utility-solar-wing'))
  const config = required(install(design(), solar, { angle: 0.1, at: 0.5 }))
  // From just before the eclipse to inside it. A single long step that only
  // sampled its sunlit start would charge as if the ship never left the Sun.
  const probe = orbiting(2e6, 1, config)
  probe.session.state.warp = 100_000
  const period = (2 * Math.PI * probe.f.y) / probe.f.vx
  let eclipse = 0
  for (let t = 0; t < 2 * period; t += 20) {
    probe.session.tick(20)
    const { f } = probe
    if (!f.irradiance && sunlight(f.bodies, f.b, f.t, f).occluder === f.b) {
      eclipse = f.t
      break
    }
  }
  assert.ok(eclipse > 0, 'Expected to cross Terra’s shadow')
  const charge = (warp: number) => {
    const { session, f } = orbiting(2e6, 1, config)
    const run = (end: number) => {
      for (let i = 0; i < 1e6 && f.t < end; i++) session.tick(end - f.t)
    }
    session.state.warp = 100_000
    run(eclipse - 80)
    assert.ok(f.irradiance)
    f.wheelCharge = 0
    session.state.warp = warp
    run(eclipse + 300)
    return { charge: required(f.wheelCharge), t: f.t, dark: !f.irradiance }
  }
  const fine = charge(4),
    fast = charge(100_000)
  near(fast.t, fine.t, 1e-6)
  assert.ok(fine.dark && fast.dark, JSON.stringify({ fine, fast }))
  assert.ok(fine.charge > 0 && fine.charge < 0.9, 'charge ' + fine.charge)
  near(fast.charge, fine.charge, 0.05)
})
