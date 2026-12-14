import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parts, emptyDesign, design, complete, build } from '../src/vehicle/parts.js'
import { drop, geometry, place, quickPoint, spine, compose } from '../src/vehicle/assembly.js'
import { unlocked } from '../src/progress/program.js'
import { start, system, stage, stats, spendDeltaV } from '../src/flight/sim.js'
const [pod] = parts.pod,
  small = parts.tank[8],
  large = parts.tank[9],
  engine = parts.engine[9]
const stack = (...list) => list.reduce((c, p, i) => place(c, p, { insert: i }), emptyDesign())
test('tanks share fuel until the next engine and serial stages fire independently', () => {
  const c = stack(pod, small, large, engine, small, engine, large, engine)
  assert.ok(complete(c))
  const f = start(system(), 2, c, false)
  assert.deepEqual(
    f.stages.map((s) => s.fuel),
    [large.fuel, small.fuel, small.fuel + large.fuel],
  )
  assert.equal(stats(f.stages).thrust, engine.force)
  assert.equal(f.stages[2].dry, pod.dry + small.dry + large.dry + engine.dry)
  stage(f)
  assert.deepEqual(
    geometry(c, f.stages.length).rows.map((r) => r.p),
    [pod, small, large, engine, small, engine],
  )
  stage(f)
  assert.equal(geometry(c, f.stages.length).rows.length, 4)
})
test('four side engines share a separation event and count toward mass and delta-v', () => {
  const c = stack(pod, large, engine)
  const tanks = place(c, small, { host: 1, at: 0.5, angle: 0 }, 4)
  assert.ok(!complete(tanks))
  const full = place(tanks, engine, quickPoint(tanks, engine))
  assert.ok(complete(full))
  assert.deepEqual(design(JSON.parse(JSON.stringify(full))), full)
  const f = start(system(), 2, full, false)
  const before = stats(f.stages)
  assert.equal(before.thrust, 5 * engine.force)
  assert.equal(before.mass - stats(build(c)).mass, 4 * (small.fuel + small.dry + engine.dry))
  spendDeltaV(f, 50)
  assert.ok(Math.abs(before.dv - stats(f.stages).dv - 50) < 0.01)
  stage(f)
  assert.equal(stats(f.stages).thrust, engine.force)
  assert.deepEqual(drop(full, 1), stack(pod, engine))
})
test('research checks every internal tank and side engine', () => {
  const c = stack(pod, parts.tank[7], small, engine)
  assert.ok(!unlocked(c, 1))
  const tanks = place(drop(c, 1), small, { host: 1, at: 0.5, angle: 0 })
  const advanced = place(tanks, parts.engine[8], { host: 1, branch: 0 })
  assert.ok(!unlocked(advanced, 1))
  assert.ok(unlocked(advanced, 7))
})
test('legacy vehicles retain their flight data after converting to editable nodes', () => {
  const c = design()
  assert.deepEqual(build(compose(c, spine(c))), build(c))
})
