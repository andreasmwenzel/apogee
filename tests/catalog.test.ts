import { test } from 'node:test'
import assert from 'node:assert/strict'
import { available, partById, parts, fuelPump } from '../src/vehicle/catalog.ts'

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
