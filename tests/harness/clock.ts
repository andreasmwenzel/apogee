// Long-run check of the mission clock. Advances 60 Hz ticks for many simulated
// years and compares Kahan summation (src/flight/clock.ts) and plain addition
// against the exact tick count. Each printed row shows the planet offset that
// the clock error would cause at Terra's orbital speed.
//
//   npm run harness:clock -- --years 10
//   npm run harness:clock -- --start 10000 --years 0.25
//
// Rounding depends on the size of t, not on the steps before it, so --start
// sets the clock to that many years and runs the window from there. Ten years
// take about two minutes. Rails warp takes far larger steps,
// so 60 Hz ticks are the worst case for accumulated rounding.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { advanceClock } from '../../src/flight/clock.ts'
import { system } from '../../src/world/system.ts'

const { values } = parseArgs({
  options: { years: { type: 'string', default: '10' }, start: { type: 'string', default: '0' } },
})
const years = Number(values.years),
  start = Number(values.start)
assert.ok(years > 0, 'Pass a positive number of years')
assert.ok(start >= 0, 'Pass a start time of zero or more years')

const bodies = system()
const terra = bodies[2]
const speed = Math.sqrt(bodies[0].mu / terra.D)
const perDay = 86400 * 60
const year = 365 * perDay
const first = Math.round(start * year)
const clock = { t: first / 60 }
let plain = clock.t
let ticks = first
const marks = [1 / 12, 1, 10, 100, 1000].filter((y) => y < years).concat(years)
const rows = []
for (const mark of marks) {
  const until = first + Math.round(mark * year)
  for (; ticks < until; ticks++) {
    advanceClock(clock, 1 / 60)
    plain += 1 / 60
  }
  const exact = ticks / 60
  const kahan = clock.t - exact,
    naive = plain - exact
  rows.push({
    'start (y)': start,
    'elapsed (y)': +mark.toFixed(3),
    'plain error (s)': naive.toExponential(2),
    'plain offset at Terra (m)': Math.abs(naive * speed).toExponential(2),
    'Kahan error (s)': kahan.toExponential(2),
    'one rounding step (s)': (exact * Number.EPSILON).toExponential(2),
  })
  assert.ok(
    Math.abs(kahan) <= exact * Number.EPSILON,
    `Kahan clock drifted by ${kahan} s after ${start} + ${mark} years`,
  )
}
console.table(rows)
console.log('Kahan clock stays within one rounding step of ticks / 60.')
