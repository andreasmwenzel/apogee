import assert from 'node:assert/strict'
import { test } from 'node:test'
import { impact } from '../src/flight/impact.ts'
import { massProperties } from '../src/flight/rcs.ts'
import { start, stage, step, system, stats, type Flight } from '../src/flight/sim.ts'
import { advanceStructure, structure } from '../src/flight/structure.ts'
import { required } from '../src/required.ts'
import {
  accessoryPosition,
  compose,
  fuelPump,
  geometry,
  partOf,
  radial,
  radialBody,
  separatorOf,
} from '../src/vehicle/assembly.ts'
import { setTankFill } from '../src/vehicle/inspection.ts'
import { parts } from '../src/vehicle/parts.ts'
import { connect } from '../src/vehicle/plumbing.ts'
import { fit, mount, testCore } from './assembly-helpers.ts'

// Direct reference for these stacks. Rebuild wet pieces on every call as
// before compilation, but sum inertia about the measured centroid directly.
function check(f: Flight) {
  const count = f.capsule ? 0 : f.stages.length
  const { rows, height } = geometry(f.hull ?? f.config, count)
  const pieces: ReturnType<typeof add>[] = []
  function add(m: number, y: number, h: number, r: number, x = 0, z = 0) {
    return { m, x, y, z, transverse: (h * h + 3 * r * r) / 12, axial: (r * r) / 2 }
  }
  for (const { n, p, base, size, rank, i } of rows) {
    const s = f.stages[count - rank]
    const tank = s?.tanks?.find((t) => t.id === (n.tankId ?? -(2 * i + 1)) * 4)
    const fuel = tank
      ? tank.fuel + tank.outlets.length * fuelPump.dry
      : p.slot === 'tank'
        ? (s.fuel * p.fuel) / s.full
        : 0
    pieces.push(add(p.dry + fuel, base - height + size / 2, size, p.diameter / 2))
    const joint = separatorOf(n)
    if (joint && n !== rows.at(-1)?.n) pieces.push(add(joint.dry, base - height, 0.15, 1))
    for (const side of n.sides) {
      if ((radial(side) || side.onRadial) && !f.stages[0].copies) continue
      const group = f.stages[0]
      for (let k = 0; k < side.copies; k++) {
        if (radial(side)) {
          const body = radialBody(parts.tank[n.index], base, side)
          const angle = side.angle + (2 * Math.PI * k) / side.copies
          const h = body.length + 3.2
          const accessories = n.sides.reduce(
            (sum, m) => sum + (m.onRadial ? (partOf(m).dry * m.copies) / (m.slot === 'fins' ? 2 : 1) : 0),
            0,
          )
          const pumps = group.tanks?.reduce((sum, t) => sum + t.outlets.length * fuelPump.dry, 0) ?? 0
          const t = group.tanks?.[k]
          const wet =
            (group.dry - accessories - pumps) / side.copies +
            (t ? t.fuel + t.outlets.length * fuelPump.dry : group.fuel / side.copies)
          pieces.push(
            add(
              wet,
              body.bottom - height + h / 2,
              h,
              body.radius,
              body.distance * Math.sin(angle),
              body.distance * Math.cos(angle),
            ),
          )
        } else if (side.slot !== 'chute') {
          const pos = accessoryPosition(n, base, side, k)
          pieces.push(
            add(partOf(side).dry / (side.slot === 'fins' ? 2 : 1), pos.y - height, 0, 0, pos.x, pos.z),
          )
        }
      }
    }
  }
  for (const s of f.stages) for (const b of s.rcs ?? []) pieces.push(add(b.fuel, b.y, 0, 0, b.x, b.z))
  const mass = stats(f.stages).mass
  const center = (axis: 'x' | 'y' | 'z') => pieces.reduce((v, b) => v + b.m * b[axis], 0) / mass
  const x = center('x'),
    y = center('y'),
    z = center('z')
  const pitch = pieces.reduce((v, b) => v + b.m * (b.transverse + (b.x - x) ** 2 + (b.y - y) ** 2), 0)
  const yaw = pieces.reduce((v, b) => v + b.m * (b.transverse + (b.z - z) ** 2 + (b.y - y) ** 2), 0)
  const roll = pieces.reduce((v, b) => v + b.m * (b.axial + (b.x - x) ** 2 + (b.z - z) ** 2), 0)
  const actual = massProperties(f)
  const expected = { mass, x, y, z, pitch, yaw, roll }
  for (const key of ['mass', 'x', 'y', 'z', 'pitch', 'yaw', 'roll'] as const)
    assert.ok(
      Math.abs(actual[key] - expected[key]) < 1e-10 * Math.max(1, Math.abs(expected[key])),
      key + ' ' + actual[key] + ' vs ' + expected[key],
    )
}

await test('uneven fuel, pump and RCS mass follow a damaged radial group until separation', () => {
  const core = mount(testCore(), parts.separator[0], { host: 0 })
  const tanks = mount(core, parts.tank[9], { host: 1, at: 0.5, angle: 1 }, 2)
  const stack = fit(mount(tanks, parts.engine[9], { host: 1, branch: 0 }), parts.separator[1])
  const fins = mount(stack, parts.fins[2], { host: 1, onRadial: true, angle: 0, at: 0.2 }, 2)
  const rcs = required(parts.utility.find((p) => p.shape === 'rcs'))
  const equipped = mount(fins, rcs, { host: 1, at: 0.85, angle: 0 }, 1)
  const linked = required(connect(equipped, equipped.nodes, 1, 0, false))
  const config = required(setTankFill(linked, '1-0-1', 21, false))
  const f = start(system(), 2, config)
  const second = start(system(), 2, config)
  check(f)
  f.rcs = true
  for (let j = 0; j < 30; j++) {
    step(f, 1 / 60, 0, 0, 0, { surge: 1 })
    check(f)
  }
  assert.ok(f.stages[0].fuel < second.stages[0].fuel)
  check(second)
  required(f.finState)['1-1-0'].damage = 1
  advanceStructure(f, 0, 1 / 60)
  assert.ok(f.hull)
  check(f)
  check(structuredClone(f))
  stage(f)
  check(f)
  stage(f)
  assert.ok(f.capsule)
  check(f)
})

await test('a proportional stage with multiple tanks updates moments through burnout', () => {
  const stack = mount(testCore(), parts.tank[9], { insert: 2 })
  const f = start(system(), 2, stack)
  assert.equal(f.stages[0].tanks, undefined)
  for (let i = 100; i >= 0; i--) {
    f.stages[0].fuel = (f.stages[0].full * i) / 100
    check(f)
  }
})

await test('a crushed engine leaves the mass and inertia of the stranded tank', () => {
  const f = start(system(), 2, testCore())
  f.stages[0].fuel *= 0.45
  check(f)
  f.gear = false
  assert.ok(impact(f, 7.1, 7.1))
  assert.equal(f.stages[0].force, 0)
  assert.ok(f.stages[0].fuel > 0)
  check(f)
})

await test('an engineless core keeps its tank but sheds the staged radial motors and fins', () => {
  const boosters = fit(
    mount(testCore(), parts.boost[1], { host: 1, at: 0.5, angle: 1 }, 2),
    parts.separator[1],
  )
  const craft = mount(boosters, parts.fins[2], { host: 1, onRadial: true, angle: 0, at: 0.2 }, 2)
  // Both motor types currently fail at the same speed. Construct the damaged
  // hull directly to exercise the compiler independently of impact thresholds.
  const f = start(system(), 2, compose(craft, craft.nodes.slice(0, -1)))
  assert.deepEqual(
    structure(f).fins.map((fin) => fin.rank),
    [2, 2],
  )
  check(f)
  stage(f)
  assert.equal(f.stages.length, 1)
  assert.equal(f.stages[0].force, 0)
  assert.ok(f.stages[0].fuel > 0)
  assert.equal(structure(f).fins.length, 0)
  check(f)
})
