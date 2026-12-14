import { design, starter } from '../src/vehicle/parts.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { beginTest, credit, laboratory, unlock, research, surveyed, ranks, projects } from '../src/progress/career.js'
import { system, start } from '../src/flight/sim.js'
import { rehearse } from '../src/vehicle/rehearsal.js'
import { unlocked } from '../src/progress/program.js'
import { createSession } from '../src/flight/session.js'
import { terraSites } from '../src/world/terra.js'

function careerDesign(level) {
  if (level <= 1) return design(starter)
  if (level === 2) return design({ ...starter, tank: 3 })
  if (level === 3) return design({ ...starter, tank: 4, engine: 10, upper: 8, boost: 3 })
  return design()
}
test('Finch can approach the edge of space by trading fins for mass, then reach orbit with new hardware', () => {
  const worlds = system(1, true)
  const test = (config) => rehearse(worlds, 2, config, true)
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
  assert.equal(rehearse(worlds, 2, orbital).orbit, true)
})
test('flight research requires a genuine flight, pays once, and spends only on a qualified upgrade', () => {
  const l = laboratory(),
    f = start(system(), 2, careerDesign(1), false)
  assert.deepEqual(credit(l, f, { altitude: 15000 }), [])
  beginTest(l, f)
  credit(l, f, { altitude: 12000 })
  credit(l, f, { altitude: 12000 })
  assert.equal(l.balance, 5)
  assert.equal(unlock(l), false)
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
test('all five field sites test distance and persist across snapshots without bypassing flight gates', () => {
  let s = createSession()
  const l = laboratory()
  assert.ok(s.dispatch({ type: 'fieldTrip', value: { config: careerDesign(1) } }))
  beginTest(l, s.state.f)
  assert.equal(s.dispatch({ type: 'sample' }), false)
  for (const p of terraSites(s.state.f)) {
    const f = s.state.f
    Object.assign(f.walk, { x: p.x, z: p.z })
    s.subscribe((e) => credit(l, f, e))
    assert.ok(s.dispatch({ type: 'sample' }))
    assert.equal(s.dispatch({ type: 'sample' }), false)
    s = createSession({ checkpoint: s.snapshot() })
  }
  assert.deepEqual(new Set(s.state.f.findings), new Set(surveyed(l)))
  assert.equal(l.balance, 25)
  assert.equal(research(l).ready, false)
  assert.equal(unlock(l), false)
})
test('each research tier can be funded with solo projects available by that tier', () => {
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
