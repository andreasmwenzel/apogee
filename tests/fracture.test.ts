import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chamber, step, totals, trials } from './harness/chamber/model.ts'
import { budgets, jointLoads } from './harness/chamber/fracture.ts'

await test('a pure external couple transmits bending without axial or shear impulse', () => {
  const [b] = chamber(trials['Pad landing']).bodies
  const [load] = jointLoads(b, b, [{ piece: b.pieces[0], x: 0, y: 0, moment: 12000 }])
  assert.equal(load.axial + load.shear, 0)
  assert.equal(load.bend, 12000)
  assert.equal(load.mode, 'Bending')
  const [full] = chamber({ ...trials['Pad landing'], fuel: 100 }).bodies
  assert.equal(jointLoads(full, full, [])[0].force, load.force)
})

await test('dissipation is shared only across connected contacts and includes spin', () => {
  const [a, b] = chamber(trials.Rupture).bodies
  const c = { ...a, spin: 2 }
  const before = [{ ...a }, b, { ...c }]
  a.vx = 0
  c.spin = 0
  const [first, second, third] = budgets([a, b, c], before, [[a, b]])
  assert.equal(first, second)
  assert.equal(first.remaining, (a.mass * 22 ** 2) / 2)
  assert.equal(third.remaining, 2 * c.inertia)
})

await test('first contact and torn interfaces are stable across solver rates', () => {
  for (const [offset, drift, descent] of [
    [-2.2, 22, 0],
    [-2.2 - 12 * Math.tan(Math.PI / 9), 22 * Math.cos(Math.PI / 9), -22 * Math.sin(Math.PI / 9)],
    [0, 22, 0],
    [4, 22, 0],
    [-4 + 12 * Math.tan(Math.PI / 9), 12 * Math.cos(Math.PI / 9), 12 * Math.sin(Math.PI / 9)],
  ]) {
    const runs = [120, 240, 480].map((hz) => {
      const w = chamber({ ...trials.Rupture, offset, drift, descent }, 1 / hz)
      const start = totals(w.bodies)
      for (let i = 0; i < 2 * hz; i++) step(w)
      const cuts = w.hits.filter((h) => h.cut)
      const work = cuts.reduce((v, h) => v + h.energy, 0)
      assert.ok(work > 0 && work <= start.K - totals(w.bodies).K)
      const pieces = w.bodies.flatMap((b) => b.pieces)
      assert.equal(pieces.filter((p) => p.tornBase).length, cuts.length)
      assert.equal(pieces.filter((p) => p.tornTop).length, cuts.length)
      return { energy: totals(w.bodies).K, time: w.hits[0].time, cuts: cuts.map((h) => [h.name, h.mode]) }
    })
    for (const run of runs) {
      assert.ok(Math.abs(run.time - runs[0].time) < 1e-9)
      assert.ok(Math.abs(run.energy - runs[0].energy) < 0.01)
      assert.deepEqual(run.cuts, runs[0].cuts)
    }
    if (offset === 0) assert.equal(runs[0].cuts.length, 3)
  }
})
