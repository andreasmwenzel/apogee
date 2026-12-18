import assert from 'node:assert/strict'
import { test } from 'node:test'
import { start, system } from '../src/flight/sim.ts'
import { design } from '../src/vehicle/parts.ts'
import { distantLight, phaseBrightness, planetshine } from '../src/render/orbital-light.ts'

void test('reflected light follows phase and the apparent size of the planet', () => {
  assert.equal(phaseBrightness(-1), 0)
  assert.equal(phaseBrightness(0), 1 / Math.PI)
  assert.equal(phaseBrightness(1), 1)
  assert.equal(planetshine(1, 0.5), 0.25)
  assert.equal(planetshine(-1, 0.5), 0)
  assert.ok(planetshine(0, 0.75) > 0)
  assert.equal(planetshine(0, 1), 0)
})

void test('a distant rocket fades with distance, backlighting and eclipse, while thrust remains visible', () => {
  const bodies = system()
  const target = start(bodies, 2, design())
  target.b.phase = 0
  Object.assign(target, { x: 0, y: -800000, z: 0, t: 0, thrust: 0 })
  const observer = { ...target, y: -810000 }
  const full = distantLight(observer, target)
  assert.ok(full > 0.3)
  observer.y = -850000
  assert.ok(distantLight(observer, target) < full / 4)
  observer.y = -790000
  assert.ok(distantLight(observer, target) < 1e-6)
  target.y = 800000
  observer.y = 790000
  assert.equal(distantLight(observer, target), 0)
  target.thrust = 1
  assert.ok(distantLight(observer, target) > 0.8)
})
