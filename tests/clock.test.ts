import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceClock, setClock } from '../src/flight/clock.ts'
import { createSession } from '../src/flight/session.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import { defaults } from '../src/vehicle/catalog.ts'

// tests/harness/clock.ts runs the same comparison over ten simulated years.
await test('thirty days of 60 Hz ticks match the tick count exactly', () => {
  const ticks = 30 * 86400 * 60
  const clock = { t: 0 }
  let plain = 0
  for (let i = 0; i < ticks; i++) {
    advanceClock(clock, 1 / 60)
    plain += 1 / 60
  }
  assert.equal(clock.t, ticks / 60)
  // Plain addition drifts by about 4 ms over the same month.
  assert.ok(Math.abs(plain - ticks / 60) > 1e-3)
})

await test('mixed physics and rails steps stay within one rounding step', () => {
  const clock = { t: 0 }
  let exact = 0n // microseconds
  for (let i = 0; i < 2_000_000; i++) {
    const rails = i % 7 === 0
    advanceClock(clock, rails ? 4.75 : 1 / 60)
    exact += rails ? 4_750_000n : 0n
  }
  const expected = Number(exact) / 1e6 + (2_000_000 - Math.ceil(2_000_000 / 7)) / 60
  assert.ok(Math.abs(clock.t - expected) <= 2 * expected * Number.EPSILON, `${clock.t - expected}`)
})

await test('setting the clock discards the previous remainder', () => {
  const clock = { t: 0, tc: 1e-12 }
  setClock(clock, 42)
  assert.deepEqual(clock, { t: 42 })
})

await test('a restored flight continues the same clock bit for bit', () => {
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config: defaults } }))
  for (let i = 0; i < 900; i++) s.tick()
  const data: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  assert.ok(isCheckpoint(data))
  assert.equal(typeof s.state.f?.tc, 'number')
  const replay = createSession({ checkpoint: data })
  for (let i = 0; i < 900; i++) {
    s.tick()
    replay.tick()
  }
  assert.equal(replay.state.f?.t, s.state.f?.t)
  assert.equal(replay.state.f?.tc, s.state.f?.tc)
  assert.equal(replay.state.f?.y, s.state.f?.y)
})
