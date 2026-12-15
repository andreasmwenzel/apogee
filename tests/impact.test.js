import { test } from 'node:test'
import assert from 'node:assert/strict'
import { impact, suspension } from '../src/flight/impact.js'
import { start, system, stats, step, stage } from '../src/flight/sim.js'
import { createSession } from '../src/flight/session.js'
import { canopyArea, deploymentSafety } from '../src/flight/parachute.js'
import { emptyDesign, install, parts, design, build } from '../src/vehicle/parts.js'
import { place, capsuleMass } from '../src/vehicle/assembly.js'
import { editStaging, stageSequence, stageHardware } from '../src/vehicle/staging.js'
import { unlocked } from '../src/progress/program.js'

const core = [parts.pod[0], parts.tank[8], parts.engine[9]].reduce((c, p) => install(c, p), emptyDesign())
const serial = install(install(core, parts.upper[7]), parts.separator[0])
const [main, drogue, radial] = parts.chute
const pod = install(core, parts.separator[0])
const full = place(install(install(pod, drogue), main), radial, { host: 0 }, 4)
const bodies = system()
const spawn = (c = core) => start(bodies, 2, c, false)
const lost = (f) => f.touchdown.damage.map((d) => d.name)
const restore = (s) => createSession({ checkpoint: JSON.parse(JSON.stringify(s.snapshot())) })

test('soft contact, a broken engine, a crushed stack and command loss have distinct outcomes', () => {
  for (const [speed, expected] of [
    [7, []],
    [7.5, ['Kite']],
    [10, ['Kite', 'T-6']],
    [25, ['Kite', 'T-6', 'Scout']],
  ]) {
    const f = spawn()
    f.stages[0].fuel = 1200
    assert.equal(impact(f, speed, -speed), speed < 25)
    assert.deepEqual(lost(f), expected)
    assert.equal(f.config.nodes.length, 3)
    if (speed === 7.5) {
      assert.equal(f.stages[0].fuel, 1200)
      assert.equal(stats(f.stages).mass, parts.pod[0].dry + parts.tank[8].dry + 1200)
      assert.equal(stats(f.stages).dv, 0)
      assert.equal(stats(f.stages).thrust, 0)
    }
    if (speed === 10) {
      assert.ok(f.capsule)
      assert.equal(stats(f.stages).mass, parts.pod[0].dry)
    }
    if (speed === 25) assert.equal(f.end, 'Impact')
  }
})

test('damage stops at a surviving upper stage, preserves fuel on reload and allows relaunch', () => {
  let s = createSession()
  s.state.f = spawn(serial)
  const f = s.state.f
  f.stages[1].fuel *= 0.7
  const fuel = f.stages[1].fuel
  Object.assign(f, { y: f.y + 0.01, vy: -9, throttle: 0 })
  s.tick()
  assert.ok(f.landed)
  assert.deepEqual(lost(f), ['Kite', 'T-6', 'Inline separator'])
  assert.ok(f.touchdown.damage[1].speed < 9)
  s = restore(s)
  const g = s.state.f
  assert.equal(g.stages.length, 1)
  assert.equal(g.stages[0].fuel, fuel)
  assert.equal(g.hull.nodes.length, 2)
  assert.deepEqual(g.config, serial)
  assert.ok(s.dispatch({ type: 'relaunch', value: false }))
  s.tick()
  assert.ok(g.thrust > 0 && g.vy > 0)
})

test('a separated pod uses its own limit, and never hits discarded stages', () => {
  for (const speed of [13.9, 14.1]) {
    const f = spawn(pod)
    stage(f)
    assert.equal(impact(f, speed, -speed), speed <= 14)
    assert.deepEqual(lost(f), speed <= 14 ? [] : ['Scout'])
  }
  const f = spawn(full)
  stage(f)
  f.pitch = Math.PI
  assert.ok(impact(f, 9, -9))
  assert.deepEqual(lost(f), ['Drogue', 'Parachute', 'Radial parachute'])
  assert.equal(f.podMass, parts.pod[0].dry)
  assert.equal(f.chutes.length, 0)
})

test('suspension absorbs vertical kinetic energy, bottoms out under load and cannot cancel drift', () => {
  const light = suspension(8000, 16, 1),
    heavy = suspension(48000, 16, 1)
  assert.equal(light.absorbed, (8000 * 16 ** 2) / 2)
  assert.ok(light.compression < 1 && !light.bottomed)
  assert.ok(heavy.bottomed && heavy.residual > 0 && heavy.residual < 16)
  assert.ok(Math.abs(heavy.absorbed + 24000 * heavy.residual ** 2 - 24000 * 16 ** 2) < 1e-6)
  const f = spawn()
  f.gear = true
  assert.ok(impact(f, 16, -16))
  assert.deepEqual(lost(f), [])
  const skid = spawn()
  skid.gear = true
  assert.ok(impact(skid, 11, -1))
  assert.deepEqual(lost(skid), ['Landing gear', 'Kite', 'T-6'])
  const fast = spawn()
  fast.gear = true
  assert.equal(impact(fast, 45, -45), false)
  assert.equal(fast.end, 'Landing gear failure')
})

test('packs have independent timing, symmetry, research gates and mass across saves', () => {
  assert.equal(install(full, radial), undefined)
  assert.ok(unlocked(install(pod, drogue), 3) && !unlocked(full, 3) && unlocked(full, 4))
  assert.equal(capsuleMass(full), parts.pod[0].dry + main.dry + drogue.dry + 4 * radial.dry)
  assert.equal(stats(build(full)).mass - stats(build(pod)).mass, 255)
  const order = (c) =>
    stageSequence({ stages: build(c), ...stageHardware(c) }, true).map((g) => g.map((a) => a.part))
  assert.deepEqual(order(design(full)), [
    ['Kite'],
    ['Capsule'],
    ['Drogue'],
    ['Parachute', '4× Radial parachute'],
  ])
  const split = editStaging(full, { index: 'chute2', direction: 1 })
  assert.deepEqual(order(design(split)).slice(-3), [['Drogue'], ['Parachute'], ['4× Radial parachute']])
  let s = createSession()
  s.state.f = spawn(design(split))
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.ok(s.dispatch({ type: 'stage' }))
  s = restore(s)
  assert.ok(s.dispatch({ type: 'staging', value: { index: 'chute2', direction: -1 } }))
  assert.equal(stageSequence(s.state.f).length, 1)
  assert.ok(s.dispatch({ type: 'stage' }))
  assert.ok(s.state.f.chutes.every((p) => p.deployed))
  assert.equal(s.dispatch({ type: 'stage' }), false)
})

test('safe, risky and unsafe track pack limits and a torn main leaves the drogue pulling', () => {
  const f = spawn(full)
  for (const [q, state] of [
    [5000, 'Safe'],
    [12000, 'Risky'],
    [16001, 'Unsafe'],
  ]) {
    f.q = q
    assert.equal(deploymentSafety(f, 0).state, state)
    assert.equal(deploymentSafety(f, 1).state, 'Safe')
  }
  f.chuteDeployed = true
  for (const p of f.chutes) p.deployed = true
  assert.ok(canopyArea(f, 25000, 1 / 60) > 0)
  assert.deepEqual(
    f.chutes.map((p) => p.torn),
    [false, true, true],
  )
  f.heatFlux = 41000
  assert.equal(deploymentSafety(f, 1).state, 'Unsafe')
  assert.equal(canopyArea(f, 20, 1), 0)
})

test('staging the drogue and mains slows a real Terra descent, and an old deployed pack resumes', () => {
  const drops = []
  for (const c of [install(pod, main), full]) {
    let s = createSession()
    s.state.f = spawn(c)
    Object.assign(s.state.f, { y: bodies[2].R + 2000, vy: -110, throttle: 0 })
    assert.ok(s.dispatch({ type: 'stage' }))
    assert.ok(s.dispatch({ type: 'stage' }))
    for (let i = 0; i < 90; i++) s.tick()
    if (c === full) assert.ok(s.dispatch({ type: 'stage' }))
    else {
      const checkpoint = s.snapshot()
      delete checkpoint.flight.chutes
      s = createSession({ checkpoint })
      assert.equal(s.state.f.chutes[0].open, checkpoint.flight.chute)
      assert.equal(stageSequence(s.state.f).length, 0)
    }
    const f = s.state.f
    for (let i = 0; i < 40000 && !f.landed && !f.end; i++) step(f, 1 / 60)
    assert.ok(f.landed && !f.chuteTorn)
    drops.push(f.touchdown.speed)
  }
  assert.ok(drops[1] < drops[0] * 0.7)
})

test('broadside contact can shear off a fitting or disconnect an intact engine', () => {
  const fitted = install(core, parts.utility[0], { at: 0.5, angle: 0 })
  const f = spawn(fitted)
  f.pitch = Math.PI / 2
  const mass = stats(f.stages).mass
  assert.ok(impact(f, 5.5, -5.5))
  assert.deepEqual(lost(f), ['Survey camera'])
  assert.equal(stats(f.stages).mass, mass - parts.utility[0].dry)
  assert.equal(f.hull.mounts.length, 0)
  assert.ok(impact(f, 6.5, -6.5))
  assert.deepEqual(
    f.touchdown.damage.map((d) => [d.name, d.reason]),
    [
      ['Kite', 'Detached'],
      ['T-6', 'Crushed'],
    ],
  )
  assert.ok(f.capsule)
})
