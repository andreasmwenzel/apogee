import { required } from '../src/required.ts'
import type { Part } from '../src/vehicle/parts.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { install, parts, emptyDesign, design, complete, build, crewed } from '../src/vehicle/parts.ts'
import { drop, geometry, place, quickPoint, spine, compose } from '../src/vehicle/assembly.ts'
import { assembleAt } from '../src/vehicle/attachment.ts'
import { lift, looseNode, restoreLoose, stackSource } from '../src/vehicle/loose.ts'
import { unlocked } from '../src/progress/program.ts'
import { start, system, stage, stats, spendDeltaV } from '../src/flight/sim.ts'
const fit = (...args: Parameters<typeof install>) => required(install(...args), 'Part installation failed')
const mount = (...args: Parameters<typeof place>) => required(place(...args), 'Part placement failed')
const [pod] = parts.pod,
  small = parts.tank[8],
  large = parts.tank[9],
  engine = parts.engine[9]
const stack = (...list: Part[]) =>
  list.reduce((c, p, i) => required(place(c, p, { insert: i })), emptyDesign())
await test('saved command pod indices retain their crew access, height and impact limit', () => {
  assert.equal(crewed(emptyDesign()), false)
  const expected = [
    ['Scout', true, 3.67, 14],
    ['Relay', false, 2.5, 12],
    ['Orion', true, 3.9372, 14],
    ['Pico', false, 2.094, 12],
    ['Pioneer', true, 4.0708, 14],
    ['Odyssey', true, 4.3714, 14],
    ['Quasar', false, 2.384, 12],
    ['Nomad', true, 4.5885, 14],
  ]
  for (const [index, row] of expected.entries()) {
    const config = design({ pod: index })
    const pod = parts.pod[index]
    const height = geometry(config).rows[0].size
    assert.deepEqual([pod.name, crewed(config), Number(height.toFixed(4)), pod.impact], row)
  }
})
await test('tanks share fuel until the next engine and serial stages fire independently', () => {
  const c = fit(
    fit(stack(pod, small, large, engine, small, engine, large, engine), parts.separator[0]),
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
await test('four side engines share a separation event and count toward mass and delta-v', () => {
  const c = stack(pod, large, engine)
  const tanks = mount(c, small, { host: 1, at: 0.5, angle: 0 }, 4)
  assert.ok(!complete(tanks))
  const full = fit(mount(tanks, engine, quickPoint(tanks, engine)), parts.separator[1])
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
await test('research checks every internal tank and side engine', () => {
  const c = stack(pod, parts.tank[7], small, engine)
  assert.ok(!unlocked(c, 1))
  const tanks = mount(drop(c, 1), small, { host: 1, at: 0.5, angle: 0 })
  const advanced = mount(tanks, parts.engine[8], { host: 1, branch: 0 })
  assert.ok(!unlocked(advanced, 1))
  assert.ok(unlocked(advanced, 7))
})
await test('legacy vehicles retain their flight data after converting to editable nodes', () => {
  const c = design()
  assert.deepEqual(build(compose(c, spine(c))), build(c))
})

await test('a parked tank retains its mounted parts and is excluded from the active vehicle', () => {
  const original = mount(stack(pod, small, engine), parts.utility[3], { host: 1, at: 0.25, angle: 0 }, 4)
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

await test('loose side tanks retain their engines and symmetry and can return to the centerline', () => {
  const core = stack(pod, large, engine)
  const withTanks = mount(core, small, { host: 1, at: 0.5, angle: 1 }, 4)
  const vehicle = mount(withTanks, engine, { host: 1, branch: 0 })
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

await test('loose parts restore only valid positions and researched hardware', () => {
  const node = looseNode(parts.utility[3], null, 2)
  const item = { node, x: 0.25, y: 0.7 }
  const advanced = { ...item, node: { slot: 'tank', index: 8, at: 0.5, angle: 1, copies: 2, engine: 8 } }
  assert.deepEqual(restoreLoose([null, {}, { ...item, x: NaN }, { ...item, y: 2 }, advanced, item], 1), [
    item,
  ])
  assert.deepEqual(restoreLoose([advanced], Infinity), [advanced])
})
