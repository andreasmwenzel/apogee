import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  partById,
  parts,
  fuelPump,
  systemPaint,
  paints,
  paintTier,
} from '../src/vehicle/catalog.ts'

await test('Each hardware definition resolves by ID and by its Assembly slot', () => {
  const ids = new Set([fuelPump.id])
  for (const part of available()) {
    assert.ok(!ids.has(part.id), part.id)
    ids.add(part.id)
    assert.equal(partById(part.id), part)
    assert.equal(parts[part.slot][part.index], part)
    assert.ok(Number.isInteger(part.tier) && part.tier > 0)
    assert.ok(part.dry >= 0)
  }
  assert.equal(parts.utility.filter((p) => p.cooling).length, 1)
})

await test('Career starts with the system trim and unlocks one paint at each new tier', () => {
  for (const color of ['red', 'green', 'blue'] as const) {
    assert.equal(paintTier(systemPaint[color], color), 1)
    assert.deepEqual(
      paints.map((_, i) => paintTier(i, color)).sort((a, b) => a - b),
      [1, 1, 2, 3, 4, 5, 6, 7],
    )
  }
})

await test('Each tank and engine family has counterparts, including the named orbital pairs', () => {
  assert.deepEqual(new Set(parts.tank.map((p) => p.family)), new Set(parts.engine.map((p) => p.family)))
  for (const tank of parts.tank.filter((p) => p.name.endsWith(' tank'))) {
    const engine = parts.engine.find((p) => p.name + ' tank' === tank.name)
    assert.equal(engine?.family, tank.family, tank.name)
  }
})
