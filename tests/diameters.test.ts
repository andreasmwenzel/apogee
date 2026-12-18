import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { rocket, RocketPiece } from '../src/render/rocket.ts'
import { diameters } from '../src/vehicle/catalog/types.ts'
import { design, emptyDesign, parts, complete } from '../src/vehicle/parts.ts'
import { geometry, transitions, radialBody } from '../src/vehicle/assembly.ts'
import { performanceAt } from '../src/flight/propulsion.ts'
import { system } from '../src/flight/sim.ts'
import { fit, mount } from './assembly-helpers.ts'

await test('Every size has a matching motor and tank. Reducers span the same distance in either direction', () => {
  for (const p of [...parts.engine, ...parts.tank]) {
    const others = p.slot === 'engine' ? parts.tank : parts.engine
    assert.ok(
      others.some((other) => other.diameter === p.diameter && other.family === p.family),
      p.name,
    )
  }
  for (const a of diameters)
    for (const b of diameters) {
      const path = transitions(a, b)
      assert.equal(path.length, Math.abs(diameters.indexOf(a) - diameters.indexOf(b)))
      assert.ok(Math.abs(path.reduce((sum, p) => sum + p.height, 0) - Math.abs(a - b) * 0.92) < 1e-8)
      let end = a
      for (const step of path) {
        assert.equal(step.from, end)
        end = step.to
      }
      assert.equal(end, b)
    }
})

await test('The six reference stacks retain their geometry and stage performance after saving', () => {
  const terra = system()[2]
  const sets = [
    [3, 19, 20],
    [1, 9, 9],
    [0, 0, 0],
    [2, 10, 11],
    [6, 2, 2],
    [8, 7, 8],
  ]
  for (const [i, [pod, tank, engine]] of sets.entries()) {
    let c = fit(fit(fit(emptyDesign(), parts.pod[pod]), parts.tank[tank]), parts.engine[engine])
    const tapered = parts.pod[pod].diameter !== parts.tank[tank].diameter
    c = tapered ? fit(c, parts.separator[3]) : mount(c, parts.separator[0], { host: 0 })
    assert.equal(c.nodes[0].separator, tapered ? 3 : 0)
    if (!parts.pod[pod].probe) c = fit(c, parts.chute[0])
    if (i === 5) {
      c = mount(mount(c, parts.boost[6], { host: 1, at: 0.5, angle: Math.PI / 2 }, 2), parts.separator[1], {
        host: 1,
        branch: 0,
      })
      const side = c.nodes[1].sides[0]
      assert.ok(side.slot === 'boost')
      const body = radialBody(parts.tank[tank], parts.engine[engine].height, side)
      assert.ok(Math.abs(body.distance - 4.39) < 1e-8)
      assert.ok(Math.abs(body.bottom - 0.14) < 1e-8)
    }
    assert.ok(complete(c))
    const restored = design(JSON.parse(JSON.stringify(c)))
    assert.deepEqual(geometry(restored), geometry(c))
    const { ratio, dv } = performanceAt(restored, terra)
    assert.ok(dv > 1900)
    if (i === 3) assert.ok(ratio > 0.8 && ratio < 1)
    else assert.ok(ratio > 1.1 && ratio < 2.3)
    const model = rocket(restored)
    const [, barrel, motor] = model.layout.rows
    assert.equal(barrel.p.diameter, diameters[i])
    assert.equal(motor.p.diameter, diameters[i])
    assert.equal(model.flames.length, parts.engine[engine].bells + (i === 5 ? 2 : 0))
    for (const row of model.layout.rows) {
      const bounds = new Box3()
      for (const piece of model.body.children) {
        if (
          !(piece instanceof RocketPiece) ||
          piece.userData.node !== row.i ||
          piece.userData.sideIndex != null ||
          piece.userData.slot !== row.p.slot
        )
          continue
        piece.updateMatrix()
        piece.geometry.computeBoundingBox()
        assert.ok(piece.geometry.boundingBox)
        bounds.union(piece.geometry.boundingBox.clone().applyMatrix4(piece.matrix))
      }
      assert.ok(Math.abs(bounds.min.y - row.base) < 0.04, row.p.name + ' lower face')
      const pack = row.p.slot === 'pod' && !row.p.probe ? 0.59 : 0
      assert.ok(Math.abs(bounds.max.y - row.top + pack) < 0.04, row.p.name + ' upper face')
    }
  }
})
