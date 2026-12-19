import assert from 'node:assert/strict'
import { test } from 'node:test'
import { impact } from '../src/flight/impact.ts'
import { start, stage, system } from '../src/flight/sim.ts'
import { structure } from '../src/flight/structure.ts'
import { compose } from '../src/vehicle/assembly.ts'
import { parts } from '../src/vehicle/parts.ts'
import { fit, mount, testCore } from './assembly-helpers.ts'

await test('a crushed engine leaves the stranded tank and its fuel', () => {
  const f = start(system(), 2, testCore())
  f.stages[0].fuel *= 0.45
  f.gear = false
  assert.ok(impact(f, 7.1, 7.1))
  assert.equal(f.stages[0].force, 0)
  assert.ok(f.stages[0].fuel > 0)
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
  stage(f)
  assert.equal(f.stages.length, 1)
  assert.equal(f.stages[0].force, 0)
  assert.ok(f.stages[0].fuel > 0)
  assert.equal(structure(f).fins.length, 0)
})
