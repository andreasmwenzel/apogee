import { install, parts } from '../src/vehicle/parts.js'
import { epochs } from '../src/world/ephemeris.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { newWalk, stepEva, jumpOff, walkSpeed, jumpSpeed } from '../src/flight/eva.js'
import { createSession } from '../src/flight/session.js'
import { stats, measure, system, step, start, defaults } from '../src/flight/sim.js'
import { range } from '../src/flight/docking.js'
import { relative, fixedPosition } from '../src/flight/rotation.js'
import { liftX, portOffset } from '../src/world/spaceport.js'
import { terraGround } from '../src/world/terra.js'
import { terrainAt, localElevation } from '../src/world/surface.js'
import { loads } from '../src/flight/loads.js'
function send(s, type, value) {
  assert.ok(s.dispatch({ type, value }), type + ' rejected at ' + s.state.f?.phase)
}
function until(s, cond) {
  let i = 0
  while (!cond(s.state.f) && !s.state.f?.end && ++i < 18000) s.tick()
  assert.ok(i < 18000, 'timeout ' + s.state.f?.phase)
  assert.ok(!s.state.f?.end, s.state.f?.end)
}
function launch(scale = 1, config = defaults) {
  const s = createSession({ rotation: true, scale, offset: epochs.dawn })
  send(s, 'launch', { site: 2, config })
  until(s, (f) => !!f)
  assert.equal(relative(s.state.f).v, 0)
  for (let i = 0; i < 3; i++) send(s, 'warp')
  until(s, (f) => !f.auto)
  assert.ok(s.state.f.orbit)
  return s
}
function stageForLanding(s) {
  until(s, (f) => !f.guidance)
  assert.ok(!s.state.f.capsule && !s.state.f.chuteDeployed)
  for (let i = 0; i < 5 && !s.state.f.capsule; i++) send(s, 'stage')
  assert.ok(s.state.f.capsule)
  send(s, 'warp', 1)
  send(s, 'warp')
  send(s, 'warp')
  until(s, (f) => measure(f).alt < 2500 && measure(f).vr < 0)
  assert.ok(!s.state.f.chute)
  send(s, 'stage')
  send(s, 'warp')
}
const restore = (s) => createSession({ checkpoint: JSON.parse(JSON.stringify(s.snapshot())) })
test('EVA walking uses a shared pace with at most a 5% slowdown at any gravity', () => {
  const bodies = system()
  const base = walkSpeed(bodies[2])
  assert.equal(base, 5.1)
  assert.ok(walkSpeed(bodies[6]) < walkSpeed(bodies[3]))
  assert.ok(walkSpeed(bodies[3]) < base)
  assert.equal(walkSpeed({ ...bodies[6], gravity: bodies[2].gravity }), base)
  for (const scale of [0.65, 1, 1.25, 'full']) {
    for (const b of system(scale).slice(1)) {
      const speed = walkSpeed(b)
      assert.ok(speed >= base * 0.95 && speed <= base)
      const f = { b, walk: newWalk() }
      const controls = { steer: 1, trim: 1 }
      const { x, z } = f.walk
      for (let i = 0; i < 60; i++) stepEva(f, controls)
      assert.ok(Math.abs(Math.hypot(f.walk.x - x, f.walk.z - z) - speed) < 1e-9)
      jumpOff(f, controls)
      assert.ok(Math.abs(Math.hypot(f.walk.jump.vx, f.walk.jump.vz) - speed) < 1e-9)
    }
  }
})

test('EVA jumps follow gravity, pause and resume from a mid-air checkpoint', () => {
  const s = createSession()
  const jump = () => s.dispatch({ type: 'jump' })
  assert.equal(jump(), false)
  send(s, 'fieldTrip', { config: defaults })
  const { walk, b } = s.state.f
  send(s, 'pause', true)
  assert.equal(jump(), false)
  send(s, 'pause', false)
  send(s, 'steer', 1)
  assert.ok(jump())
  const launchSpeed = walk.jump.velocity
  const ground = terraGround(walk.x, walk.z, portOffset(s.state.f))
  send(s, 'steer', -1)
  send(s, 'trim', 1)
  walk.bearing = Math.PI / 2
  for (let i = 0; i < 15; i++) s.tick()
  const rise = walk.jump.height + terraGround(walk.x, walk.z, portOffset(s.state.f)) - ground
  assert.ok(Math.abs(rise - (0.25 * launchSpeed - 0.5 * b.gravity * 0.25 ** 2)) < 1e-9)
  assert.ok(Math.abs(walk.x - (liftX + 5.1 * 0.25)) < 1e-9)
  assert.equal(walk.z, 0)
  assert.equal(walk.heading, Math.PI / 2)
  assert.equal(jump(), false)
  send(s, 'pause', true)
  const saved = restore(s)
  s.tick()
  assert.deepEqual(walk, saved.state.f.walk)
  for (const session of [s, saved]) send(session, 'pause', false)
  for (let i = 0; i < 30; i++) {
    s.tick()
    saved.tick()
    assert.deepEqual(walk, saved.state.f.walk)
  }
  assert.equal(walk.jump, undefined)
  assert.ok(jump())
})

test('standing jumps have no air control and use the same push-off on every world', () => {
  for (const id of [2, 6, 7, 9]) {
    const s = createSession()
    send(s, 'fieldTrip', { config: defaults })
    const f = s.state.f
    f.b = s.state.bodies[id]
    send(s, 'jump')
    send(s, 'trim', 1)
    let peak = 0
    while (f.walk.jump && s.state.tick < 600) {
      peak = Math.max(peak, f.walk.jump.height)
      s.tick()
    }
    assert.ok(Math.abs(peak - 3.4 ** 2 / (2 * f.b.gravity)) < 0.001)
    assert.ok(Math.abs(s.state.tick / 60 - (2 * 3.4) / f.b.gravity) < 1 / 60)
    assert.equal(f.walk.z, 0)
    s.tick()
    assert.ok(f.walk.z < 0)
  }
})

test('crew returns a lunar sample through atmosphere and parachute recovery', () => {
  let s = launch(1, install(install(defaults, parts.chute[0]), parts.separator[0]))
  send(s, 'transfer', 6)
  until(s, (f) => !f.transfer)
  const initial = stats(s.state.f.stages).dv
  send(s, 'land')
  until(s, (f) => f.landed)
  let f = s.state.f
  assert.ok(f.touchdown.speed < 1)
  assert.ok(stats(f.stages).dv < initial)
  assert.ok(Math.abs(measure(f).alt - terrainAt(f.b, measure(f), f.t)) < 0.01)
  const pos = fixedPosition(f)
  assert.equal(s.dispatch({ type: 'jump' }), false)
  send(s, 'eva')
  // The landing site changes with the mass of the fitted recovery hardware.
  const ground = () =>
    localElevation(
      f.b,
      Math.atan2(pos.x, pos.y),
      Math.atan2(pos.z, Math.hypot(pos.x, pos.y)),
      f.walk.x,
      f.walk.z,
    )
  const startHeight = ground()
  send(s, 'steer', 1)
  send(s, 'jump')
  for (let i = 0; i < 80; i++) s.tick()
  assert.ok(f.walk.jump.height > 1.4)
  assert.equal(s.dispatch({ type: 'sample' }), false)
  assert.equal(s.dispatch({ type: 'eva' }), false)
  send(s, 'steer', -1)
  const midair = restore(s)
  for (let i = 80; i < 180; i++) s.tick()
  const rise = f.walk.jump.height + ground() - startHeight
  assert.ok(Math.abs(rise - (3 * jumpSpeed - 0.5 * f.b.gravity * 3 ** 2)) < 1e-6)
  until(s, (f) => !f.walk.jump)
  send(midair, 'steer', 0)
  send(midair, 'trim', -1)
  until(midair, (f) => !f.walk.jump)
  assert.deepEqual(midair.state.f.walk, f.walk)
  assert.ok(!s.dispatch({ type: 'eva' }))
  assert.equal(f.walk.jump, undefined)
  assert.ok(f.walk.x > 5)
  assert.ok(Math.abs(fixedPosition(f).x - pos.x) < 0.01)
  assert.ok(!s.dispatch({ type: 'relaunch' }))
  send(s, 'sample')
  assert.ok(!s.dispatch({ type: 'sample' }))
  s = restore(s)
  f = s.state.f
  send(s, 'steer', -1)
  until(s, (f) => f.walk.x < 4)
  send(s, 'eva')
  send(s, 'relaunch')
  until(s, (f) => !f.auto)
  send(s, 'return')
  stageForLanding(s)
  until(s, (f) => f.chute)
  assert.ok(f.peakHeat > 600 && f.capsule)
  until(s, (f) => f.landed)
  assert.equal(f.b.id, 2)
  assert.ok(f.touchdown.speed < 8)
  assert.deepEqual(f.samples, [6])
  assert.equal(s.state.warp, 1)
})
test('Earth-sized Terra parked orbit agrees with circular speed and survives ablative entry', () => {
  const s = launch('full', install(install(defaults, parts.chute[0]), parts.separator[0])),
    f = s.state.f
  assert.equal(f.b.R, 6371000)
  const m = measure(f)
  assert.ok(m.v > 7700 && m.v < 7900 && Math.abs(m.v - m.circular) < 20)
  send(s, 'return')
  stageForLanding(s)
  until(s, (f) => f.landed)
  assert.ok(f.shield > 0 && f.shield < 48)
  assert.ok(f.peakG < 10)
})
test('thermal protection and structural margins can be exhausted', () => {
  const f = start(system(), 2, defaults)
  f.q = 0
  for (let i = 0; i < 300 && !f.end; i++) loads(f, 0.05, 8000, 0.1)
  assert.equal(f.end, 'Thermal failure')
  const g = start(system(), 2, defaults)
  g.gLoad = 36
  for (let i = 0; i < 300 && !g.end; i++) loads(g, 0, 0, 0.1)
  assert.equal(g.end, 'Structural failure')
})
test('station approach, checkpoint, transfer and undock conserve propellant', () => {
  let s = launch()
  send(s, 'dock')
  until(s, (f) => f.guidance === 'Approach')
  s = restore(s)
  until(s, (f) => f.docked)
  const f = s.state.f
  assert.ok(Math.abs(range(f) - 14) < 0.08)
  const fuel = () => f.stages.reduce((a, v) => a + v.fuel, f.stationFuel)
  const total = fuel()
  send(s, 'refuel')
  assert.ok(Math.abs(fuel() - total) < 1e-6)
  assert.equal(s.state.warp, 1)
  assert.ok(!s.dispatch({ type: 'throttle', value: 1 }))
  for (let i = 0; i < 180; i++) s.tick()
  assert.ok(Math.abs(range(f) - 14) < 0.08)
  send(s, 'undock')
  for (let i = 0; i < 240; i++) s.tick()
  assert.ok(range(f) > 15)
})
test('all four interplanetary windows to stable orbits, with live gravity changes', () => {
  const orbit = launch()
  for (const id of [1, 3, 4, 5]) {
    let s = restore(orbit)
    const before = stats(s.state.f.stages).dv
    send(s, 'route', id)
    until(s, (f) => f.b.id === 0 || !f.transfer)
    assert.equal(s.state.f.b.id, 0)
    s = restore(s)
    until(s, (f) => !f.transfer)
    const f = s.state.f
    assert.equal(f.b.id, id)
    assert.ok(f.orbit && measure(f).e < 0.001)
    assert.ok(stats(f.stages).dv < before)
  }
})

test('manual deorbit, pod separation and deployment use the normal staging sequence', () => {
  const s = launch(1, install(install(defaults, parts.chute[0]), parts.separator[0]))
  assert.equal(s.dispatch({ type: 'entry' }), false)
  send(s, 'gear')
  send(s, 'gear')
  send(s, 'node', { axis: 'prograde', amount: -50 })
  send(s, 'execute')
  until(s, (f) => !f.node)
  until(s, (f) => measure(f).vr < 0 && measure(f).pe < f.b.H)
  stageForLanding(s)
  until(s, (f) => f.chute)
  until(s, (f) => f.landed)
  assert.ok(s.state.f.touchdown.speed < 8)
})
test('a gentle sideways landing loses the gear but spares the hull', () => {
  for (const angle of [0, Math.PI / 2]) {
    const s = createSession()
    send(s, 'launch', { site: 6, auto: false, config: defaults })
    until(s, (f) => !!f)
    const f = s.state.f
    f.pitch = angle
    f.y += 0.5
    f.vy = -2
    send(s, 'throttle', 0)
    send(s, 'gear')
    for (let i = 0; i < 40; i++) s.tick()
    assert.ok(f.landed)
    if (!angle) assert.ok(f.gear && f.touchdown.suspension.absorbed > 0)
    else assert.ok(f.gearBroken && !f.gear && !f.touchdown.suspension)
  }
})

test('a circular orbit returns within 5 m after one analytical period at maximum coast step', () => {
  for (const scale of [1, 'full']) {
    const f = start(system(scale, true), 2, defaults, false)
    const r = f.b.R + (scale === 1 ? 90000 : 400000)
    const period = 2 * Math.PI * Math.sqrt(r ** 3 / f.b.mu)
    Object.assign(f, { throttle: 0, y: r, vx: Math.sqrt(f.b.mu / r) })
    const n = Math.ceil(period / 0.5)
    for (let i = 0; i < n; i++) step(f, period / n)
    assert.ok(Math.hypot(f.x, f.y - r, f.z) < 5)
    assert.ok(Math.abs(measure(f).r - r) < 0.001)
  }
})

test('air follows the tilted rotating planet and drag responds to relative speed', () => {
  const f = start(system('full', true), 2, defaults, false)
  f.throttle = 0
  assert.ok(measure(f).v > 400)
  assert.equal(relative(f).v, 0)
  step(f, 1 / 60)
  assert.equal(f.q, 0)
  assert.equal(f.drag, 0)
  const g = start(f.bodies, 2, defaults, false)
  g.throttle = 0
  g.vy = 100
  step(g, 1 / 60)
  assert.ok(Math.abs(g.q - 0.5 * g.b.rho * 100 ** 2) < 1e-6)
  assert.ok(g.drag > 0)
})

test('a deployed canopy inflates at the same rate under static and rotating air', () => {
  const values = []
  for (const rotation of [false, true]) {
    const f = start(system('full', rotation), 2, defaults, false)
    Object.assign(f, {
      throttle: 0,
      chute: 0.3,
      chuteDeployed: true,
      chutes: [{ index: 0, copies: 1, deployed: true, open: 0.3 }],
      shield: 48,
      capsule: true,
      vy: -30,
      y: f.y + 1000,
    })
    step(f, 1 / 60)
    values.push(f.chute)
  }
  assert.ok(values[0] > 0.3)
  assert.equal(values[0], values[1])
})

test('career launch checks both main hardware and attached equipment', () => {
  const s = createSession()
  const allowed = (config, tier) =>
    s.dispatch({ type: 'launch', value: { site: 2, config: { ...defaults, ...config }, tier } })
  const camera = { mounts: [{ at: 0.6, angle: 0, index: 0 }] }
  assert.equal(allowed({ engine: 6 }, 1), false)
  assert.equal(allowed({ mounts: [{ ...camera.mounts[0], index: 11 }] }, 1), false)
  assert.equal(allowed(camera, 1), false)
  assert.equal(allowed(camera, 4), true)
})
