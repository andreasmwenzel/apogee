import { required } from '../src/required.ts'
import { navigationTarget, projection } from '../src/ui/navball.ts'
import { autoExecuteTier, ranks, laboratory, unlock } from '../src/progress/career.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { createSession, type FlightEvent } from '../src/flight/session.ts'
import { measure, stats, start } from '../src/flight/sim.ts'
import { design } from '../src/vehicle/parts.ts'
import { predict, period, cost, sequence, burnTarget } from '../src/flight/maneuvers.ts'

function setup() {
  const session = createSession()
  const f = start(session.state.bodies, 2, design(), false)
  session.state.f = f
  f.throttle = 0
  f.y += 140000
  f.vx = measure(f).circular * 1.08
  f.vz = -350
  f.vy = 140
  session.tick()
  assert.ok(f.orbit)
  const send = (type: string, value?: unknown) => session.dispatch({ type, value })
  const edit = (axis: string, amount: number) => send('node', { axis, amount })
  return { session, f, send, edit }
}
const near = (a: number, b: number, tolerance: number) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

await test('an inclined, eccentric orbit can be circularized at either apsis or in between', () => {
  for (const angle of [0, 1.2, Math.PI, 4.1]) {
    const { f, edit, send } = setup()
    const initial = measure(f)
    assert.ok(edit('angle', angle))
    assert.ok(send('circularize'))
    const { at, result } = predict(f)
    near(result.e, 0, 1e-10)
    near(result.inclination, initial.inclination, 1e-10)
    near(measure(at).r, initial.p / (1 + initial.e * Math.cos(angle)), 1e-6)
    near(measure(at).ap, initial.ap, 1e-6)
  }
})
await test('warped flight hits the exact node time, charges the requested vector and matches prediction', () => {
  const { f, session, send, edit } = setup()
  const events: FlightEvent[] = []
  session.subscribe((e) => events.push(e))
  const initial = stats(f.stages).dv
  edit('eta', 790.1234)
  edit('normal', 120)
  edit('prograde', 55)
  edit('radial', -38)
  assert.ok(f.node)
  const dv = cost(f.node),
    time = f.node.at
  const { at, result } = predict(f)
  assert.equal(stats(f.stages).dv, initial)
  send('pause')
  assert.ok(send('execute'))
  assert.ok(!session.state.pause)
  assert.ok(!edit('normal', 10))
  const checkpoint: unknown = JSON.parse(JSON.stringify(session.snapshot()))
  assert.ok(isCheckpoint(checkpoint))
  const copy = createSession({ checkpoint })
  for (const s of [session, copy]) {
    assert.ok(s.state.f)
    for (let i = 0; i < 400 && s.state.f.node; i++) s.tick()
  }
  assert.deepEqual(copy.snapshot(), session.snapshot())
  assert.equal(session.state.warp, 1)
  assert.equal(events.filter((e) => e.type === 'burn').length, 1)
  near(f.t, time, 1e-7)
  near(stats(f.stages).dv, initial - dv, 1e-6)
  const m = measure(f)
  near(m.ap, result.ap, 2)
  near(m.pe, result.pe, 2)
  near(m.inclination, result.inclination, 1e-6)
  near(Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z), 0, 2)
})
await test('unarmed nodes wait a revolution, can be disarmed, and never spend fuel on cancellation', () => {
  const { session, f, send, edit } = setup()
  const initial = stats(f.stages).dv
  edit('eta', 0.1)
  edit('prograde', 50)
  for (let i = 0; i < 10; i++) session.tick()
  assert.ok(f.node)
  near(f.node.at - f.t, period(f), 0.1)
  assert.ok(send('execute'))
  session.tick()
  assert.ok(send('disarm'))
  assert.equal(session.state.warp, 1)
  assert.equal(stats(f.stages).dv, initial)
  assert.ok(!send('transfer', 6))
  assert.ok(send('removeNode'))
  assert.ok(!f.node)
  assert.ok(!send('execute'))
})
await test('insufficient fuel and invalid edits cannot trigger a burn, manual thrust tracks the plan', () => {
  const { send, edit, f } = setup()
  const initial = structuredClone(f.stages)
  assert.ok(!edit('prograde', NaN))
  assert.ok(!edit('armed', 1))
  assert.ok(edit('prograde', 90000))
  assert.ok(!send('execute'))
  assert.deepEqual(f.stages, initial)
  send('throttle', 0.5)
  assert.ok(!f.node && f.manualBurn)
  assert.ok(!edit('normal', 45))
})

await test('a prograde burn at Pe followed by circularization at Ap raises the entire orbit', () => {
  const { session, f, send, edit } = setup()
  const initial = measure(f)
  const execute = () => {
    assert.ok(send('execute'))
    for (let i = 0; f.node && i < 400; i++) session.tick()
    assert.ok(!f.node)
    return measure(f)
  }
  edit('angle', 0)
  edit('prograde', 100)
  const raised = execute()
  assert.ok(raised.ap > initial.ap + 100000)
  near(raised.pe, initial.pe, 3)
  edit('angle', Math.PI)
  send('circularize')
  const final = execute()
  near(final.ap, raised.ap, 5)
  near(final.pe, raised.ap, 5)
})

await test('a maneuver spanning stages pays the full delta-v and emits staging once', () => {
  const { session, f, edit, send } = setup()
  // Isolate sequential staging. Parallel ignition also burns core propellant.
  f.stages[0].airStart = true
  const stages = f.stages.length
  const initial = stats(f.stages).dv
  const dv = initial - stats(f.stages.slice(1)).dv + 1
  const events: string[] = []
  session.subscribe((e) => events.push(e.type))
  edit('eta', 0.2)
  edit('prograde', dv)
  assert.ok(send('execute'))
  for (let i = 0; i < 15; i++) session.tick()
  near(stats(f.stages).dv, initial - dv, 1e-6)
  assert.equal(stages - f.stages.length, 1)
  assert.equal(events.filter((e) => e === 'staged').length, 1)
})

await test('queue burns across two orbits, coast to a new apsis and auto-circularize', () => {
  const { session, send, edit, f } = setup()
  const events: FlightEvent[] = []
  session.subscribe((e) => {
    if (e.type === 'burn') events.push(e)
  })
  edit('angle', 0)
  edit('prograde', 100)
  const { result } = predict(f)
  assert.ok(send('appendNode'))
  assert.ok(!send('execute'))
  edit('angle', Math.PI)
  assert.ok(send('circularize'))
  assert.ok(send('execute'))
  for (let i = 0; i < 800 && f.node; i++) session.tick()
  assert.equal(events.length, 2)
  assert.equal(session.state.warp, 1)
  assert.ok(!f.node)
  near(measure(f).pe, result.ap, 6)
  near(measure(f).ap, result.ap, 6)
})

await test('reading a two-burn preview at different cadences preserves replay and event order', () => {
  const { session, f, send, edit } = setup()
  edit('angle', 0)
  edit('prograde', 100)
  assert.ok(send('appendNode'))
  edit('angle', Math.PI)
  assert.ok(send('circularize'))
  assert.ok(f.node)
  const before = sequence(f)[1].prediction.result.ap
  // The editor changes the last leg. Vary the first leg directly in this fixture.
  f.node.prograde += 1
  assert.notEqual(sequence(f)[1].prediction.result.ap, before)
  const checkpoint = session.snapshot()
  function replay(interval: number, reads: number) {
    const copy = createSession({ checkpoint })
    const events: FlightEvent[] = []
    copy.subscribe((event) => events.push(event))
    assert.ok(copy.dispatch({ type: 'execute' }))
    const flight = copy.state.f
    assert.ok(flight)
    for (let i = 0; i < 800 && flight.node; i++) {
      if (i % interval === 0) for (let j = 0; j < reads; j++) sequence(flight)
      copy.tick()
    }
    assert.equal(events.filter((event) => event.type === 'burn').length, 2)
    return { checkpoint: copy.snapshot(), events }
  }
  const baseline = replay(1, 0)
  assert.deepEqual(replay(15, 1), baseline)
  assert.deepEqual(replay(1, 3), baseline)
})

await test('manual tracking passes the node without spending fuel or moving the planned vector', () => {
  const { session, f, send, edit } = setup()
  edit('eta', 0.2)
  edit('normal', 17)
  edit('radial', -25)
  edit('prograde', 32)
  const fuel = stats(f.stages).dv
  const target = required(burnTarget(f))
  assert.ok(send('flyNode'))
  assert.ok(f.node?.tracking && !f.node.armed)
  for (let i = 0; i < 60; i++) session.tick()
  const burn = required(f.manualBurn)
  assert.ok(f.t > target.at)
  assert.equal(stats(f.stages).dv, fuel)
  for (const k of ['x', 'y', 'z'] as const) near(burn[k], target[k], 1e-8)
  const aim = required(navigationTarget(f, measure(f)))
  near(aim.v, Math.hypot(17, 25, 32), 1e-8)
  const pitch = Math.acos(aim.vr / aim.v)
  const yaw = Math.atan2(aim.vn, aim.vt)
  for (const sign of [1, -1]) {
    const view = projection({ pitch: sign === 1 ? pitch : pitch + Math.PI, yaw, bank: 0.38 })
    const [x, y, depth] = view(aim.vt / aim.v, aim.vn / aim.v, aim.vr / aim.v)
    near(Math.hypot(x, y), 0, 1e-8)
    near(depth, sign, 1e-8)
  }
  assert.ok(send('finishBurn'))
  assert.ok(!burnTarget(f))
})

await test('manual burns subtract delivered thrust, retain steering errors and advance only on request', () => {
  const { session, f, send, edit } = setup()
  edit('eta', 2)
  edit('normal', 20)
  assert.ok(send('appendNode'))
  edit('prograde', 4)
  const first = required(f.node)
  const arrival = first.at + required(first.next).at
  const planned = required(burnTarget(f))
  f.pitch = 0
  f.align = false
  assert.ok(send('throttle', 0.5))
  const m = measure(f)
  session.tick()
  assert.ok(!send('finishBurn'))
  const actual = required(f.manualBurn)
  const impulse = Math.hypot(actual.x - planned.x, actual.y - planned.y, actual.z - planned.z)
  assert.ok(impulse > 0)
  near(actual.x, planned.x - impulse * m.ux, 1e-8)
  near(actual.y, planned.y - impulse * m.uy, 1e-8)
  near(actual.z, planned.z - impulse * m.uz, 1e-8)
  assert.ok(required(navigationTarget(f, measure(f))).v > 20)
  const saved: unknown = JSON.parse(JSON.stringify(session.snapshot()))
  assert.ok(isCheckpoint(saved))
  const copy = createSession({ checkpoint: saved })
  for (const s of [copy, session]) {
    s.tick()
    assert.ok(s.dispatch({ type: 'throttle', value: 0 }))
    s.tick()
    assert.ok(s.dispatch({ type: 'finishBurn' }))
    const next = required(s.state.f?.node)
    assert.equal(next.at, arrival)
    assert.equal(next.armed, false)
    assert.equal(next.prograde, 4)
  }
  assert.deepEqual(copy.snapshot(), session.snapshot())
})

await test('only final-tier research enables automatic burns in Career, including restored plans', () => {
  assert.equal(autoExecuteTier, ranks.length)
  const lab = laboratory({ level: 6, balance: 70, earned: ['planet'] })
  const { session, edit, send } = setup()
  edit('prograde', 20)
  assert.ok(send('execute'))
  const career = createSession({
    checkpoint: session.snapshot(),
    canAutoExecute: () => lab.level >= autoExecuteTier,
  })
  assert.equal(career.state.f?.node?.armed, false)
  assert.equal(career.state.warp, 1)
  assert.ok(!career.dispatch({ type: 'execute' }))
  assert.ok(unlock(lab))
  assert.equal(career.state.f?.node?.armed, false)
  assert.ok(career.dispatch({ type: 'execute' }))
})
