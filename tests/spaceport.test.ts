import { required } from '../src/required.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { nearbyActions } from '../src/flight/eva.ts'
import { createSession } from '../src/flight/session.ts'
import { rotateLanded } from '../src/flight/rotation.ts'
import { geometry } from '../src/vehicle/assembly.ts'
import { design, emptyDesign, starter, type Design } from '../src/vehicle/parts.ts'
import { egress } from '../src/render/crew-lift.ts'
import {
  apronRadius,
  blocked,
  gantry,
  hangar,
  liftX,
  padVehicle,
  portOffset,
  tanks,
} from '../src/world/spaceport.ts'
import { terraSites, valleyHeight, seaLevel } from '../src/world/terra.ts'

function survey(config: Design) {
  const session = createSession({ rotation: true })
  assert.ok(session.dispatch({ type: 'fieldTrip', value: { config } }))
  return session
}

await test('the crew lift follows the built command module without creating a powered flight', () => {
  for (const config of [design(starter), design()]) {
    const session = survey(config)
    const f = required(session.state.f)
    assert.equal(f.stages.length, 0)
    assert.ok(padVehicle(f))
    const layout = geometry(config)
    const start = egress(f, layout, false)
    assert.ok(start.height > layout.rows[0].base && start.height < layout.height)
    assert.equal(egress(f, layout, true).height, 0)
    for (let i = 0; i < 60; i++) session.tick()
    const ride = egress(f, layout, false)
    assert.equal(ride.x, liftX)
    assert.ok(ride.height > 0 && ride.height < start.height)
    const resumed = createSession({ checkpoint: session.snapshot() })
    assert.deepEqual(egress(required(resumed.state.f), layout, false), ride)
    for (let i = 0; i < 90; i++) session.tick()
    assert.equal(egress(f, layout, false).height, 0)
    assert.deepEqual(f.config, config)
  }
})

await test('walking interrupts the lift, respects the rocket footprint and reaches the first sample', () => {
  const session = survey(design(starter))
  const f = required(session.state.f)
  session.dispatch({ type: 'steer', value: -1 })
  for (let i = 0; i < 60; i++) session.tick()
  assert.equal(egress(f, geometry(f.config), false).height, 0)
  const walk = required(f.walk)
  assert.ok(walk.x > 0 && walk.x < liftX)
  session.dispatch({ type: 'steer', value: 1 })
  for (let i = 0; i < 225; i++) session.tick()
  assert.ok(walk.x < terraSites(f)[0].x - 2.7)
  assert.ok(session.dispatch({ type: 'sample' }))
  assert.deepEqual(f.findings, ['basalt'])
  for (const p of terraSites(f)) {
    assert.ok(Math.hypot(p.x, p.z) > apronRadius)
    assert.ok(!blocked(p.x, p.z, true))
  }
  for (const p of [gantry, hangar, ...tanks]) assert.ok(blocked(p.x, p.z, false))
})

await test('jumping cancels the lift, blocks boarding in flight and stops at the rocket', () => {
  const session = survey(design(starter))
  const f = required(session.state.f)
  const layout = geometry(f.config)
  assert.ok(session.dispatch({ type: 'steer', value: -1 }))
  assert.ok(session.dispatch({ type: 'jump' }))
  assert.equal(egress(f, layout, false).height, 0)
  assert.deepEqual(nearbyActions(f), [])
  for (let i = 0; i < 60; i++) session.tick()
  const walk = required(f.walk)
  assert.equal(walk.jump, undefined)
  assert.ok(walk.x >= 3.6 && walk.x < liftX)
  assert.equal(egress(f, layout, false).height, 0)
  assert.deepEqual(
    nearbyActions(f).map((a) => a.action),
    ['endSurvey'],
  )
})

await test('an empty design leaves the mount walkable and distant landings leave the port behind', () => {
  const f = required(survey(emptyDesign()).state.f)
  assert.ok(!padVehicle(f))
  assert.equal(egress(f, geometry(f.config), false).height, 0)
  assert.ok(!blocked(0, 0, false))
  f.fieldTrip = false
  f.t = 320
  rotateLanded(f, f.t)
  const p = required(portOffset(f))
  assert.ok(Math.hypot(p.x, p.z) < 1e-6)
  f.x += 2000
  assert.equal(portOffset(f), null)
})

await test('a probe remains on the pad while the survey team starts on foot', () => {
  const f = required(survey(design({ ...starter, pod: 1 })).state.f)
  assert.ok(padVehicle(f))
  const ride = egress(f, geometry(f.config), false)
  assert.equal(ride.height, 0)
  assert.equal(ride.x, liftX)
  assert.deepEqual(nearbyActions(f), [])
})

await test('a survey can cross the old field boundary, resume and walk back to the rocket', () => {
  const session = survey(design(starter))
  session.dispatch({ type: 'trim', value: -1 })
  for (let i = 0; i < 4800; i++) session.tick()
  const walk = required(session.state.f?.walk)
  assert.ok(walk.z > 400)
  const resumed = createSession({ checkpoint: session.snapshot() })
  const f = required(resumed.state.f)
  assert.equal(required(f.walk).z, walk.z)
  resumed.dispatch({ type: 'trim', value: 1 })
  for (let i = 0; i < 4800; i++) resumed.tick()
  assert.ok(Math.abs(required(f.walk).z) < 1e-6)
  assert.ok(nearbyActions(f).some((a) => a.action === 'endSurvey'))
})

await test('the northern inlet stops walkers at the visible shoreline', () => {
  const session = survey(design(starter))
  session.dispatch({ type: 'trim', value: 1 })
  for (let i = 0; i < 2400; i++) session.tick()
  const { x, z } = required(session.state.f?.walk)
  assert.ok(z < -100 && z > -190)
  assert.ok(valleyHeight(x, z) >= seaLevel)
  assert.ok(valleyHeight(x, z - 0.1) < seaLevel)
})
