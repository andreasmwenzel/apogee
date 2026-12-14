import test from 'node:test'
import assert from 'node:assert/strict'
import { logResult, records, reserve, medal } from '../src/campaign/record.js'

test('a better intercept carries extra propellant to its landing and nowhere else', () => {
  const log = records()
  logResult(log, 1, { success: false, score: 67 })
  assert.equal(reserve(log, 2), 0)
  logResult(log, 1, { success: true, score: 91 })
  assert.equal(logResult(log, 1, { success: true, score: 61 }), 91)
  assert.equal(reserve(log, 2), 0.91)
  assert.equal(reserve(log, 3), 0)
  assert.equal(reserve(log, 5), 0)
  const restored = records(JSON.parse(JSON.stringify(log)))
  assert.equal(restored[1].attempts, 3)
  assert.equal(medal(restored[1].best), 'Gold')
})
