import { required } from '../src/required.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/flight/session.ts'
import { defaults } from '../src/flight/sim.ts'
import { createEvaMotion, legs } from '../src/render/eva-motion.ts'
import { systemModels } from '../src/render/palette.ts'
import { astronaut } from '../src/render/astronaut.ts'
import { crew } from '../src/crew.ts'
import { valleyHeight } from '../src/world/terra.ts'

function field(body = 2) {
  const session = createSession()
  const send = (type: string, value?: unknown) => assert.ok(session.dispatch({ type, value }))
  send('fieldTrip', { config: defaults })
  const f = required(session.state.f)
  f.b = session.state.bodies[body]
  const motion = createEvaMotion()
  motion.tick(f)
  function advance(ticks = 1) {
    for (let i = 0; i < ticks; i++) {
      session.tick()
      motion.tick(f)
    }
    return motion.sample(f, 1)
  }
  return { f, send, advance, sample: (fraction: number) => motion.sample(f, fraction) }
}

await test('sampling EVA between ticks is continuous, independent of render rate and frozen on pause', () => {
  const a = field(),
    b = field()
  for (const run of [a, b]) run.send('steer', 1)
  let last = a.sample(1)
  for (let i = 0; i < 90; i++) {
    const next = a.advance()
    assert.deepEqual(a.sample(0), last)
    assert.ok(Math.abs(a.sample(0.5).x - (last.x + next.x) * 0.5) < 1e-10)
    a.sample(0.75)
    last = next
  }
  assert.deepEqual(b.advance(90), last)
  a.send('pause', true)
  const frozen = a.sample(0.32)
  a.advance(12)
  assert.deepEqual(a.sample(0.32), frozen)
})

await test('walking the same distance on Terra and Selene uses the same number of strides', () => {
  const cyclesPerMetre = (body: number) => {
    const { advance, send } = field(body)
    send('steer', 1)
    const start = advance(60)
    const end = advance(60)
    return (end.phase - start.phase) / (end.x - start.x)
  }
  assert.ok(Math.abs(cyclesPerMetre(2) - cyclesPerMetre(6)) < 1e-9)
})

await test('the planted boot stays fixed and both knee chains reach their targets on a slope', () => {
  const { advance, send } = field()
  send('steer', 1)
  advance(60)
  let contact: number | undefined,
    checks = 0
  for (let i = 0; i < 120; i++) {
    const p = advance()
    const { feet, bob } = legs(p, (x, z) => x * 0.14 - z * 0.04)
    for (const foot of feet) {
      const { hip, knee, z, y } = foot
      assert.ok(Math.abs(z + 0.31 * Math.sin(hip) + 0.299 * Math.sin(hip + knee)) < 1e-7)
      assert.ok(Math.abs(y - 0.732 - bob + 0.31 * Math.cos(hip) + 0.299 * Math.cos(hip + knee)) < 1e-7)
    }
    if (p.phase % 1 < 0.17) {
      const x = p.x + feet[1].z
      if (contact !== undefined) {
        assert.ok(Math.abs(contact - x) < 1e-7)
        checks++
      }
      contact = x
    } else contact = undefined
  }
  assert.ok(checks > 10)
})

await test('a jump eases into flight, absorbs touchdown and returns to idle on every rig', () => {
  const { advance, send, f } = field()
  const rigs = crew.map(({ id }) => systemModels(null).create(astronaut, id))
  send('jump')
  const early = advance(3)
  const apex = advance(18)
  assert.ok(early.air < apex.air && apex.air > 0.98)
  while (required(f.walk).jump) advance()
  const landing = advance(6)
  assert.ok(landing.impact > 0.95)
  const idle = advance(60)
  assert.ok(idle.air < 1e-6 && idle.impact === 0)
  f.fieldSamples = 1
  const reach = advance(25)
  assert.ok(reach.reach > 0.99)
  for (const p of [early, apex, landing, idle, reach]) {
    for (const rig of rigs) {
      rig.walk(p, valleyHeight)
      rig.root.updateMatrixWorld()
      rig.root.traverse((part) => assert.ok(part.matrixWorld.elements.every(Number.isFinite)))
    }
  }
})

await test('crossing the heading seam takes the short turn and a blocked explorer stops stepping', () => {
  const { advance, send, f } = field()
  const walk = required(f.walk)
  walk.bearing = 0.02
  send('trim', 1)
  const start = advance(50)
  walk.bearing = -0.02
  assert.ok(Math.abs(advance(30).heading - start.heading) < 0.05)
  send('trim', 0)
  send('steer', 1)
  walk.bearing = 0
  // Stop at the basalt shelf. The old 140 m edge is open ground now.
  walk.z = 0
  walk.x = 20.19
  const stopped = advance(100)
  assert.ok(stopped.stride < 1e-8)
  assert.equal(advance(2).phase, stopped.phase)
})

await test('the Terran keeps the moving joints and visor within a 40 mesh budget', () => {
  const rig = systemModels(null).create(astronaut, 'terran')
  let meshes = 0
  rig.root.traverse((node) => {
    if ('isMesh' in node && node.isMesh) meshes++
  })
  assert.ok(meshes <= 40)
})
