import assert from 'node:assert/strict'
import test from 'node:test'
import { approach, advance, projectedX, impactTime } from '../src/descent/flight.ts'

const approaches = [
  ['Selene', 1, 4.6, 7.3],
  ['Ember', -1, 5, 5.9],
  ['Frost', 1, 5, 6.7],
] as const
function fly(
  level: number,
  direction: number,
  release: number,
  brakeAt: number,
  reserve = 0,
  correct = true,
) {
  const f = approach(level, reserve)
  f.phase = 'flying'
  for (let i = 0; i < 120 * 60 && !f.result; i++) {
    const t = i / 120
    const compensate = level === 1 ? t >= 6.2 && t < 7.2 : level === 2 && t >= 8.3 && t < 10.2
    advance(f, t < release ? direction : correct && compensate ? -1 : 0, t >= brakeAt, 1 / 120)
  }
  assert.ok(f.result)
  return { ...f, result: f.result }
}
for (const [level, [name, dir, release, brake]] of approaches.entries()) {
  await test(name + ' can be landed without docking fuel and rewards a centered approach', () => {
    const clean = fly(level, dir, release, brake)
    assert.ok(clean.result.success)
    const touchdown = clean.result.touchdown
    assert.ok(touchdown.remaining > 0 && touchdown.remaining < 1)
    assert.ok(touchdown.time > 0 && Math.abs(touchdown.vy) < 2)
    if (level) assert.equal(fly(level, dir, release, brake, 0, false).result.headline, 'Off target')
    assert.ok(clean.result.score >= 90 && clean.result.score <= 100)
    assert.ok(clean.result.score > fly(level, dir, release + 0.4, brake).result.score)
    assert.ok(fly(level, dir, release, brake, 1).fuel > clean.fuel)
    assert.equal(fly(level, dir, release, Infinity).result.headline, 'Hard impact')
    assert.equal(fly(level, dir, release, 0).result.headline, 'Fuel exhausted')
    assert.equal(fly(level, dir, 0, brake).result.headline, 'Off target')
  })
}
await test('the coast marker predicts touchdown after releasing lateral jets', () => {
  const f = approach(0)
  f.phase = 'flying'
  for (let i = 0; i < 400; i++) advance(f, 1, false, 1 / 120)
  const predicted = projectedX(f, impactTime(f))
  while (!f.result) advance(f, 0, false, 1 / 120)
  assert.ok(Math.abs(f.x - predicted) < 0.01)
})
