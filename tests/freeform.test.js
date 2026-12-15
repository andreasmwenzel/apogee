import { test } from 'node:test'
import assert from 'node:assert/strict'
import { install, parts, emptyDesign, design, complete, build } from '../src/vehicle/parts.js'
import { drop, geometry, place, quickPoint, spine, compose } from '../src/vehicle/assembly.js'
import { assembleAt } from '../src/vehicle/attachment.js'
import { lift, looseNode, restoreLoose, stackSource } from '../src/vehicle/loose.js'
import { unlocked } from '../src/progress/program.js'
import { start, system, stage, stats, spendDeltaV } from '../src/flight/sim.js'
const [pod] = parts.pod,
  small = parts.tank[8],
  large = parts.tank[9],
  engine = parts.engine[9]
const stack = (...list) => list.reduce((c, p, i) => place(c, p, { insert: i }), emptyDesign())
test('tanks share fuel until the next engine and serial stages fire independently', () => {
  const c = install(
    install(stack(pod, small, large, engine, small, engine, large, engine), parts.separator[0]),
    parts.separator[0],
  )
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
  const full = install(place(tanks, engine, quickPoint(tanks, engine)), parts.separator[1])
  assert.ok(complete(full))
  assert.deepEqual(design(JSON.parse(JSON.stringify(full))), full)
  const f = start(system(), 2, full, false)
  const before = stats(f.stages)
  assert.equal(before.thrust, 5 * engine.force)
  assert.equal(
    before.mass - stats(build(c)).mass,
    4 * (small.fuel + small.dry + engine.dry + parts.separator[1].dry),
  )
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

test('a parked tank retains its mounted parts and is excluded from the active vehicle', () => {
  const original = place(stack(pod, small, engine), parts.utility[3], { host: 1, at: 0.25, angle: 0 }, 4)
  const source = stackSource(original, 1)
  const bare = lift(original, source)
  const parked = { node: looseNode(small, source), tail: source.tail, x: 0.2, y: 0.3 }
  assert.deepEqual(bare, stack(pod))
  const [item] = restoreLoose(JSON.parse(JSON.stringify([parked])), 1)
  assert.deepEqual(item, parked)
  const restored = assembleAt(bare, small, { insert: 1 }, 1, {
    loose: item,
    part: item.node,
    tail: item.tail,
  })
  assert.deepEqual(restored, original)
})

test('loose side tanks retain their engines and symmetry and can return to the centerline', () => {
  const core = stack(pod, large, engine)
  const withTanks = place(core, small, { host: 1, at: 0.5, angle: 1 }, 4)
  const vehicle = place(withTanks, engine, { host: 1, branch: 0 })
  const side = spine(vehicle)[1].sides[0]
  const [item] = restoreLoose([{ node: side, x: 0.1, y: 0.4 }], 1)
  const source = { loose: item, part: item.node }
  assert.deepEqual(assembleAt(core, small, { host: 1, at: 0.5, angle: 1 }, 1, source), vehicle)
  assert.deepEqual(
    assembleAt(core, small, { insert: 3 }, 1, source),
    stack(pod, large, engine, small, engine),
  )
  const sideEngine = { i: 1, j: 0, engine: true, part: side }
  assert.deepEqual(lift(vehicle, sideEngine), withTanks)
  assert.deepEqual(looseNode(engine, sideEngine), { slot: 'engine', index: engine.index, sides: [] })
})

test('loose parts restore only valid positions and researched hardware', () => {
  const node = looseNode(parts.utility[3], null, 2)
  const item = { node, x: 0.25, y: 0.7 }
  const advanced = { ...item, node: { slot: 'tank', index: 8, at: 0.5, angle: 1, copies: 2, engine: 8 } }
  assert.deepEqual(restoreLoose([null, {}, { ...item, x: NaN }, { ...item, y: 2 }, advanced, item], 1), [
    item,
  ])
  assert.deepEqual(restoreLoose([advanced], Infinity), [advanced])
})
