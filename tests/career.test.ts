import { flyAscent } from './harness/manual-ascent.ts'
import { required } from '../src/required.ts'
import type { Design } from '../src/vehicle/parts.ts'
import { design, starter } from '../src/vehicle/parts.ts'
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

function careerDesign(level: number) {
  if (level <= 1) return design(starter)
  if (level === 2) return design({ ...starter, tank: 3 })
  if (level === 3)
    return design({ ...starter, tank: 4, engine: 10, upper: { tank: 18, engine: 19 }, boost: 3 })
  return design()
}
await test('Finch can approach the edge of space by trading fins for mass, then reach orbit with new hardware', () => {
  const worlds = system()
  const test = (config: Design) => {
    const result = rehearse(worlds, 2, config)
    return { ...result, ap: required(result.ap, 'Missing apogee') }
  }
  const first = careerDesign(1),
    high = careerDesign(2),
    orbital = careerDesign(3)
  const predicted = test(first)
  assert.ok(predicted.ap > 21000 && predicted.ap < 23000)
  assert.ok(predicted.steps[1].t > 36 && predicted.steps[1].t < 37)
  const lean = { ...first, tank: 9, fins: 0 }
  assert.ok(unlocked(lean, 1))
  assert.ok(test({ ...lean, fins: 1 }).ap < worlds[2].H)
  assert.ok(test(lean).ap > worlds[2].H)
  assert.ok(!unlocked(high, 1) && unlocked(high, 2))
  assert.ok(test(high).ap > 55000)
  assert.ok(!unlocked(orbital, 2) && unlocked(orbital, 3))
  const session = createSession()
  assert.ok(session.dispatch({ type: 'launch', value: { config: orbital, site: 2, tier: 3 } }))
  flyAscent(session)
  assert.ok(session.state.f?.orbit)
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
