import { required } from '../src/required.ts'
import { design, install, parts } from '../src/vehicle/parts.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { logResult, records, reserve, medal } from '../src/campaign/record.ts'
import { handoff } from '../src/campaign/handoff.ts'
import { createSession } from '../src/flight/session.ts'
import { measure } from '../src/flight/sim.ts'
import { range } from '../src/flight/docking.ts'
import { fieldTarget } from '../src/world/survey.ts'
import { contract } from '../src/campaign/contracts.ts'

await test('a better intercept carries extra propellant to its landing and nowhere else', () => {
  const log = records()
  logResult(log, 1, { success: false, score: 67 })
  assert.equal(reserve(log, 2), 0)
  logResult(log, 1, { success: true, score: 91 })
  assert.equal(logResult(log, 1, { success: true, score: 61 }), 91)
  assert.equal(reserve(log, 2), 0.91)
  assert.equal(reserve(log, 3), 0)
  assert.equal(reserve(log, 5), 0)
  const restored = records(JSON.parse(JSON.stringify(log)))
  assert.equal(restored[1].attempts, 3)
  assert.equal(medal(restored[1].best), 'Gold')
})

await test('capture leads to a docked, refuellable ship on the station orbit', () => {
  const session = createSession({ checkpoint: handoff(1, { score: 81 }, design()) })
  const f = required(session.state.f)
  assert.ok(f.docked)
  for (let i = 0; i < 240; i++) session.tick()
  assert.ok(Math.abs(range(f) - 14) < 1e-6)
  assert.ok(session.dispatch({ type: 'refuel' }))
  assert.ok(session.dispatch({ type: 'undock' }))
  assert.ok(session.dispatch({ type: 'transfer', value: 6 }))
})

for (const level of [0, 1, 2])
  await test(
    'survey, board and bring home surface material from ' + ['Selene', 'Ember', 'Frost'][level],
    () => {
      const result = { score: 93, touchdown: { x: 2, vx: 0, vy: -1.6, remaining: 0.22, time: 14 } }
      const session = createSession({
        checkpoint: handoff(
          level * 3 + 2,
          result,
          required(install(required(install(design(), parts.chute[0])), parts.separator[0])),
        ),
      })
      const f = required(session.state.f)
      const command = (type: string, value?: number) => session.dispatch({ type, value })
      assert.ok(f.landed && f.eva)
      assert.ok(!command('sample'))
      function walk() {
        for (let i = 0; i < 1200 && !required(fieldTarget(f)).near; i++) {
          const { x, z } = required(fieldTarget(f))
          const walk = required(f.walk)
          command('steer', Math.sign(x - walk.x))
          command('trim', Math.sign(walk.z - z))
          session.tick()
        }
      }
      walk()
      assert.ok(command('sample'))
      assert.ok(!command('eva'))
      walk()
      assert.ok(command('eva'))
      assert.ok(command('relaunch'))
      for (let i = 0; i < 2000 && f.auto; i++) session.tick()
      assert.ok(f.orbit, f.phase)
      assert.ok(command('return'), f.phase)
      for (let i = 0; i < 15000 && f.guidance; i++) session.tick()
      assert.ok(!f.capsule && !f.guidance)
      assert.ok(command('stage'))
      assert.ok(f.capsule)
      for (let i = 0; i < 3; i++) command('warp')
      for (let i = 0; i < 3000 && measure(f).alt > 2500; i++) session.tick()
      assert.ok(command('stage'))
      for (let i = 0; i < 3000 && !f.landed && !f.end; i++) session.tick()
      assert.ok(f.landed, JSON.stringify([f.phase, f.t, f.end, f.event]))
      assert.equal(f.b.id, 2)
      assert.ok(f.samples.includes(6 + level))
    },
  )
await test('cargo rewards depend on a successful delivery and the chosen objective', () => {
  const load = (index: number, mode = 1, clears = 0, pod = 0) => contract(index, mode, clears, { pod })
  assert.equal(load(0).met({ success: true, turn: 79 }), false)
  assert.equal(load(0).met({ success: true, turn: 80 }), true)
  assert.equal(load(1).met({ success: true, duration: 12 }), false)
  assert.equal(load(1, 2).met({ success: true, offset: 0.2 }), true)
  assert.equal(load(2, 2).met({ success: false, touchdown: { x: 0 } }), false)
  assert.equal(load(2, 1).met({ success: true, touchdown: { remaining: 0.3 } }), true)
  assert.ok(load(2, 1, 0, 2).trim < load(2).trim)
  assert.equal(load(1).shift, load(1).shift)
  assert.notEqual(load(1).shift, load(1, 1, 1).shift)
})
