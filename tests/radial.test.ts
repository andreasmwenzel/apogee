import test from 'node:test'
import assert from 'node:assert/strict'
import { fit, mount, testCore } from './assembly-helpers.ts'
import { parts, design } from '../src/vehicle/parts.ts'
import { drop, place, geometry, radialBody, radial } from '../src/vehicle/assembly.ts'
import { assembleAt } from '../src/vehicle/attachment.ts'
import { restoreLoose } from '../src/vehicle/loose.ts'
import { installedParts } from '../src/vehicle/inspection.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { structure, liveNodes, advanceStructure } from '../src/flight/structure.ts'
import { beginTest, credit, laboratory } from '../src/progress/career.ts'
import { start, system, stage, stats } from '../src/flight/sim.ts'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { required } from '../src/required.ts'

const pos = { host: 1, angle: Math.PI / 2, at: 0.5 }
const point = { host: 1, onRadial: true, angle: 0, at: 0.2 }
const rcs = required(parts.utility.find((p) => p.shape === 'rcs'))
for (const parent of [parts.tank[9], parts.boost[1]])
  for (const copies of [1, 2, 4]) {
    await test(`${copies}× ${parent.name} carries one accessory per copy until separation`, () => {
      const core = mount(testCore(), parts.fins[1], { ...pos, angle: 0 })
      const group = mount(core, parent, pos, copies)
      const ready = fit(
        parent.slot === 'tank' ? mount(group, parts.engine[9], { host: 1, branch: 1 }) : group,
        parts.separator[1],
      )
      const fitted = mount(
        mount(ready, parts.fins[2], point, 4),
        rcs,
        { ...point, at: 0.8, angle: Math.PI / 2 },
        2,
      )
      const sides = fitted.nodes[1].sides
      assert.deepEqual(
        sides.map((m) => m.copies),
        [2, copies, copies, copies],
      )
      assert.deepEqual(design(JSON.parse(JSON.stringify(fitted))), fitted)
      assert.deepEqual(drop(fitted, 1, 1), core)
      const m = sides[1]
      assert.ok(radial(m))
      const body = radialBody(parts.tank[8].length, geometry(core).rows[1].base, m)
      const items = installedParts(fitted)
      for (let k = 0; k < copies; k++) {
        const fin = required(items.find((t) => t.key === '1-2-' + k))
        const a = m.angle + (k * 2 * Math.PI) / copies
        assert.ok(Math.abs(fin.x - (body.distance + body.radius + 0.31) * Math.sin(a)) < 1e-9)
        assert.ok(Math.abs(fin.z - (body.distance + body.radius + 0.31) * Math.cos(a)) < 1e-9)
        assert.equal(fin.y, body.start + body.length * point.at)
      }
      const session = createSession()
      assert.ok(session.dispatch({ type: 'launch', value: { site: 2, config: fitted } }))
      const saved: unknown = JSON.parse(JSON.stringify(session.snapshot()))
      assert.ok(isCheckpoint(saved))
      const f = required(createSession({ checkpoint: saved }).state.f)
      assert.equal(f.stages[0].rcs?.length, copies)
      assert.equal(f.stages[0].lift, (parts.fins[2].lift * copies) / 2)
      assert.equal(structure(f).fins.length, 2 + copies)
      assert.ok(Math.abs(massProperties(f).mass - stats(f.stages).mass) < 1e-6)
      if (copies > 1) {
        const survivor = structure(f).fins.at(-1)
        required(f.finState)['1-2-0'].damage = 1
        advanceStructure(f, 0, 1 / 60)
        assert.equal(structure(f).fins.length, 1 + copies)
        assert.deepEqual(structure(f).fins.at(-1), survivor)
      }
      stage(f)
      assert.equal(f.stages.length, 1)
      assert.equal(f.stages[0].rcs, undefined)
      assert.equal(structure(f).fins.length, 2)
      assert.equal(liveNodes(f)[1].sides.length, 1)
      assert.deepEqual(installedParts(fitted, 1), installedParts(core))
      assert.ok(Math.abs(massProperties(f).mass - stats(f.stages).mass) < 1e-6)
    })
  }
await test('a parked booster retains its children and resizes the whole set together', () => {
  const core = testCore()
  assert.equal(place(core, rcs, point), undefined)
  const fitted = mount(mount(core, parts.boost[1], pos, 2), rcs, point, 4)
  const [node, ...children] = fitted.nodes[1].sides
  const [loose] = restoreLoose([{ node, children, x: 0.1, y: 0.8 }], 10)
  const moved = required(
    assembleAt(core, parts.boost[1], pos, 4, {
      loose,
      part: { ...node, copies: 4 },
      children: loose.children,
    }),
  )
  assert.deepEqual(
    moved.nodes[1].sides.map((m) => m.copies),
    [4, 4],
  )
  assert.equal(place(moved, rcs, point), undefined)
  assert.ok(place(moved, rcs, { ...point, onRadial: false }))
})

await test('science equipment must still be attached at the milestone', () => {
  const boosters = fit(mount(testCore(), parts.boost[1], pos, 2), parts.separator[1])
  const fitted = mount(boosters, parts.utility[3], point)
  for (const attached of [true, false]) {
    const f = start(system(), 2, fitted, false)
    const lab = laboratory()
    beginTest(lab, f)
    if (!attached) stage(f)
    credit(lab, f, { altitude: 16000 })
    assert.equal(lab.earned.includes('record'), attached)
  }
})
