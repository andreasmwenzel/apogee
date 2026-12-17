import { surfaceMotion } from '../src/flight/rotation.ts'
import { positions } from '../src/world/ephemeris.ts'
import type { Design } from '../src/vehicle/parts.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { available, install, parts, design, build, emptyDesign, complete } from '../src/vehicle/parts.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { createSession } from '../src/flight/session.ts'
import { measure, stats, start, step, system, rad } from '../src/flight/sim.ts'
import { projection } from '../src/ui/navball.ts'

function fly(auto = true) {
  const session = createSession()
  session.dispatch({ type: 'launch', value: { site: 2, auto, config: design() } })
  return session
}

await test('launch rejects partial drafts without supplying missing hardware', () => {
  const session = createSession()
  const launch = (config?: Partial<Design>) =>
    session.dispatch({ type: 'launch', value: { site: 2, config } })
  assert.equal(launch(), false)
  assert.equal(launch({}), false)
  assert.equal(launch({ ...design(), engine: -1 }), false)
  assert.equal(launch({ ...design(), pod: 999 }), false)
  assert.equal(launch({ ...design(), tank: undefined }), false)
  assert.equal(
    launch({
      nodes: [
        { slot: 'pod', index: 0, sides: [] },
        { slot: 'tank', index: -1, sides: [] },
        { slot: 'upper', index: 0, sides: [] },
      ],
    }),
    false,
  )
  const draft = emptyDesign()
  for (const slot of ['pod', 'tank', 'upper', 'engine'] as const) {
    assert.equal(complete(draft), false)
    assert.equal(launch(draft), false)
    assert.deepEqual(design(JSON.parse(JSON.stringify(draft))), draft)
    draft[slot] = 0
  }
  assert.equal(launch(draft), true)
  assert.ok(session.state.f)
  assert.deepEqual(session.state.f.config, draft)
})

await test('catalog IDs, tier gates and valid blueprints', () => {
  const inventory = available()
  assert.equal(new Set(inventory.map((p) => p.id)).size, inventory.length)
  assert.equal(available(7).length, inventory.length)
  assert.ok(available(1).length < inventory.length)
  for (const p of inventory) {
    const blueprint = install(design(), p, { angle: 0.1, at: 0.5 })
    assert.ok(blueprint, p.id)
    const { mass, dv, thrust } = stats(build(blueprint))
    assert.ok(mass > 0 && dv > 0 && thrust > 0, p.id)
  }
  const c = install(design(), parts.utility[2], { angle: 0, at: 0.6 })
  assert.ok(c)
  assert.equal(install(c, parts.utility[3], { angle: 0, at: 0.6 }), undefined)
  assert.equal(stats(build(c)).mass - stats(build(design())).mass, 165)
})

await test('off-axis thrust, attitude and velocity in 3D', () => {
  const f = start(system(), 2, design(), false)
  f.pitch = 25 * rad
  f.yaw = 40 * rad
  for (let i = 0; i < 90; i++) step(f, 1 / 60)
  assert.ok(f.z < 0 && f.vz < 0)
  const m = measure(f)
  const motion = surfaceMotion(f, m)
  assert.ok(Math.abs(Math.atan2(motion.vn, motion.vt) - f.yaw) < 0.1 * rad)
  assert.ok(Math.abs(Math.hypot(m.vt, m.vr, m.vn) - m.v) < 1e-9)
  const target = projection(f)(
    Math.cos(f.yaw) * Math.sin(f.pitch),
    Math.sin(f.yaw) * Math.sin(f.pitch),
    Math.cos(f.pitch),
  )
  assert.ok(Math.abs(target[2] - 1) < 1e-9)
})
await test('inclined orbit preserves inclination and energy', () => {
  const f = start(system(), 2, design(), false)
  f.throttle = 0
  f.y += 90000
  const v = measure(f).circular
  f.vx = v * 0.6
  f.vz = -v * 0.8
  const initial = measure(f)
  for (let i = 0; i < 4000; i++) step(f, 0.5)
  const after = measure(f)
  assert.ok(Math.abs(initial.inclination - after.inclination) < 1e-7)
  assert.ok(Math.abs(after.alt - initial.alt) < 2)
})
await test('commands replay from a JSON checkpoint without browser state', () => {
  const a = fly(false)
  const cmd = (type: string, value?: number | string) => ({ type, value })
  a.dispatch(cmd('yaw', 0.5))
  for (let i = 0; i < 200; i++) a.tick()
  const checkpoint: unknown = JSON.parse(JSON.stringify(a.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  const b = createSession({ checkpoint })
  for (const s of [a, b]) {
    for (const c of [
      cmd('steer', 1),
      cmd('yaw', 0),
      cmd('bank', 1),
      cmd('stage'),
      cmd('hold', 'prograde'),
      cmd('throttle', 0.65),
    ]) {
      assert.ok(s.dispatch(c))
      for (let i = 0; i < 21; i++) s.tick()
    }
  }
  assert.deepEqual(a.snapshot(), b.snapshot())
  assert.ok(a.state.f)
  assert.ok(a.state.f.z !== 0)
})
await test('flight events work with a headless mission observer and transfer snapshot', () => {
  const a = fly(),
    events: string[] = []
  assert.ok(a.state.f)
  const stop = a.subscribe((e) => events.push(e.type))
  for (let i = 0; i < 3; i++) a.dispatch({ type: 'warp' })
  for (let i = 0; i < 1500 && a.state.f.auto; i++) a.tick()
  assert.ok(events.includes('staged') && events.includes('orbit'))
  assert.ok(a.dispatch({ type: 'transfer', value: 6 }))
  stop()
  const checkpoint: unknown = JSON.parse(JSON.stringify(a.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  const b = createSession({ checkpoint })
  assert.ok(b.state.f)
  for (let i = 0; i < 4000 && b.state.f.transfer; i++) b.tick()
  assert.equal(b.state.f.b.id, 6)
  assert.ok(b.state.f.orbit)
  assert.ok(!b.state.f.transfer)
})

await test('a manual vertical climb has the same motion at 1× and 25×', () => {
  const real = fly(false),
    warped = fly(false)
  for (let i = 0; i < 3; i++) warped.dispatch({ type: 'warp' })
  assert.equal(warped.state.warp, 25)
  for (let i = 0; i < 51; i++) {
    for (let j = 0; j < 25; j++) real.tick()
    warped.tick()
  }
  assert.ok(real.state.f && warped.state.f)
  const f = warped.state.f,
    m = measure(f)
  const atSpeed = measure(real.state.f)
  assert.ok(Math.abs(m.alt - atSpeed.alt) < 1e-6)
  assert.ok(Math.abs(m.v - atSpeed.v) < 1e-6)
  assert.ok(Math.abs(m.horizontal - atSpeed.horizontal) < 1e-6)
  assert.ok(Math.abs(m.vr - atSpeed.vr) < 1e-6)
  assert.ok(surfaceMotion(f, m).horizontal < 1)
  assert.ok(Math.abs(f.pitch - real.state.f.pitch) < 1e-9)
  assert.ok(Math.abs(f.pitch) < 0.1 * rad)
  assert.ok(m.ap > m.alt && m.pe < 0 && !f.orbit)
  assert.ok(f.thrust != null)
  const expected = (f.thrust - f.drag) / stats(f.stages).mass - m.g + m.horizontal ** 2 / m.r
  warped.dispatch({ type: 'warp', value: 1 })
  warped.tick()
  assert.ok(Math.abs((measure(f).vr - m.vr) * 60 - expected) < 0.01)
})

await test('time warp steps up and down without wrapping', () => {
  const s = fly(false)
  const warp = (value: 'up' | 'down' | number) => {
    s.dispatch({ type: 'warp', value })
    return s.state.warp
  }
  assert.equal(warp('down'), 1)
  assert.deepEqual(
    Array.from({ length: 4 }, () => warp('up')),
    [5, 10, 25, 25],
  )
  assert.equal(warp('down'), 10)
  assert.equal(warp(1), 1)

  const f = s.state.f
  assert.ok(f)
  f.throttle = 0
  f.y = f.b.R + f.b.H + 50000
  f.x = f.z = 0
  s.state.warp = 2000
  assert.equal(warp('up'), 5000)
  assert.equal(warp('up'), 5000)
  assert.equal(warp('down'), 1000)
  s.state.warp = 250
  assert.equal(warp('down'), 100)
  // Thrust limits the available rates but leaves slowing down possible.
  s.state.warp = 250
  f.throttle = 1
  assert.equal(warp('up'), 250)
  assert.equal(warp('down'), 25)

  f.docked = true
  assert.equal(s.dispatch({ type: 'warp', value: 'up' }), false)
})

await test('valid holds take manual control and an unknown hold leaves the pilot alone', () => {
  const session = fly()
  const hold = (value: string) => session.dispatch({ type: 'hold', value })
  assert.equal(hold('sideways'), false)
  assert.equal(session.state.f?.auto, true)
  for (const mode of ['prograde', 'retrograde', 'up', 'down']) {
    assert.ok(hold(mode))
    assert.equal(session.state.f?.hold, mode)
    assert.equal(session.state.f?.auto, false)
  }
  assert.ok(hold('free'))
  assert.equal(session.state.f?.hold, null)
})

await test('reopening a system retains its ephemeris without folding the epoch into mission time twice', () => {
  const epoch = Date.UTC(2026, 0, 1) / 1000
  const t = 31 * 86400
  const settings = { scale: 1.25 }
  const first = createSession({ ...settings, epoch })
  const reopened = createSession({ ...settings, epoch: epoch + t })
  const expected = positions(first.state.bodies, t)
  const actual = positions(reopened.state.bodies, 0)
  for (const [i, point] of actual.entries()) {
    assert.ok(Math.hypot(point.x - expected[i].x, point.y - expected[i].y) < 0.01)
  }
  assert.deepEqual(positions(createSession({ ...settings, epoch: epoch + t }).state.bodies, 0), actual)
})
