import { careerDesign } from './harness/career-design.ts'
import { required } from '../src/required.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginTest,
  credit,
  laboratory,
  unlock,
  research,
  surveyed,
  ranks,
  projects,
} from '../src/progress/career.ts'
import { system, start } from '../src/flight/sim.ts'
import { rehearse } from '../src/vehicle/rehearsal.ts'
import { unlocked } from '../src/progress/program.ts'
import { createSession } from '../src/flight/session.ts'
import { terraSites } from '../src/world/terra.ts'

await test('career unlocks gate hardware by tier', () => {
  const first = careerDesign(1),
    high = careerDesign(2),
    orbital = careerDesign(3)
  assert.ok(unlocked({ ...first, tank: 9, fins: 0 }, 1))
  assert.ok(!unlocked(high, 1) && unlocked(high, 2))
  assert.ok(!unlocked(orbital, 2) && unlocked(orbital, 3))
  const session = createSession()
  assert.ok(session.dispatch({ type: 'launch', value: { config: orbital, site: 2, tier: 3 } }))
})

await test('starter rehearsal records ignition, cutoff and a coast to apogee', () => {
  const result = rehearse(system(), 2, careerDesign(1))
  const [ignition, cutoff, upper] = result.steps
  const apogee = required(result.steps.at(-1))
  assert.match(cutoff.name, /cutoff/)
  assert.match(upper.name, /cutoff/)
  assert.equal(apogee.name, 'Apogee')
  assert.ok(ignition.t < cutoff.t && cutoff.t < upper.t && upper.t < apogee.t)
  assert.ok(ignition.alt < cutoff.alt && cutoff.alt < upper.alt && upper.alt < apogee.alt)
  assert.ok(required(result.ap) >= Math.max(apogee.alt, ...result.samples))
})
await test('flight research requires a genuine flight, pays once, and spends only on a qualified upgrade', () => {
  const l = laboratory(),
    f = start(system(), 2, careerDesign(1), false)
  assert.deepEqual(credit(l, f, { altitude: 15000 }), [])
  beginTest(l, f)
  credit(l, f, { altitude: 12000 })
  credit(l, f, { altitude: 12000 })
  assert.equal(l.balance, 5)
  assert.equal(unlock(l), false)
  assert.ok(f.testFlight)
  f.testFlight.separations.push({ fuel: 300, full: 6000 })
  credit(l, f, { type: 'staged', altitude: 12000 })
  assert.equal(l.balance, 5)
  f.testFlight.separations.push({ fuel: 299, full: 6000 })
  credit(l, f, { type: 'staged', altitude: 12000 })
  assert.equal(unlock(l), true)
  assert.equal(l.balance, 0)
  assert.equal(l.level, 2)
  assert.equal(unlock(l), false)
})
await test('all five field sites test distance and persist across snapshots without bypassing flight gates', () => {
  let s = createSession()
  const l = laboratory()
  assert.ok(s.dispatch({ type: 'fieldTrip', value: { config: careerDesign(1) } }))
  assert.ok(s.state.f)
  beginTest(l, s.state.f)
  assert.equal(s.dispatch({ type: 'sample' }), false)
  for (const p of terraSites(s.state.f)) {
    const f = required(s.state.f)
    Object.assign(required(f.walk), { x: p.x, z: p.z })
    s.subscribe((e) => credit(l, f, e))
    assert.ok(s.dispatch({ type: 'sample' }))
    assert.equal(s.dispatch({ type: 'sample' }), false)
    s = createSession({ checkpoint: s.snapshot() })
  }
  assert.deepEqual(new Set(required(s.state.f).findings), new Set(surveyed(l)))
  assert.equal(l.balance, 25)
  assert.equal(required(research(l)).ready, false)
  assert.equal(unlock(l), false)
})
await test('each research tier can be funded with solo projects available by that tier', () => {
  const lab = laboratory()
  for (const rank of ranks.slice(1)) {
    for (const p of projects.filter(
      (p) =>
        p.level === lab.level &&
        !['sync', 'exchange', 'grove', 'relaySite', 'quartz', 'uplink', 'basalt'].includes(p.id),
    )) {
      lab.balance += p.points
      lab.earned.push(p.id)
    }
    assert.ok(unlock(lab), rank.name)
  }
  assert.equal(research(lab), undefined)
})
