// Long-run check of the mission clock. Advances 60 Hz ticks for many simulated
// years and compares Kahan summation (src/flight/clock.ts) and plain addition
// against the exact tick count. Each printed row shows the planet offset that
// the clock error would cause at Terra's orbital speed.
//
//   npm run harness:clock -- --years 10
//
// Ten years take about two minutes. Rails warp takes far larger steps,
// so 60 Hz ticks are the worst case for accumulated rounding.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { advanceClock } from '../../src/flight/clock.ts'
import { system } from '../../src/world/system.ts'

const { values } = parseArgs({ options: { years: { type: 'string', default: '10' } } })
const years = Number(values.years)
assert.ok(years > 0, 'Pass a positive number of years')

const bodies = system()
const terra = bodies[2]
const speed = Math.sqrt(bodies[0].mu / terra.D)
const perDay = 86400 * 60
const clock = { t: 0 }
let plain = 0
let ticks = 0
const marks = [1 / 12, 1, 10, 100, 1000].filter((y) => y < years).concat(years)
const rows = []
for (const mark of marks) {
  const until = Math.round(mark * 365 * perDay)
  for (; ticks < until; ticks++) {
    advanceClock(clock, 1 / 60)
    plain += 1 / 60
  }
  const exact = ticks / 60
  const kahan = clock.t - exact,
    naive = plain - exact
  rows.push({
    years: +mark.toFixed(3),
    'plain error (s)': naive.toExponential(2),
    'plain offset at Terra (m)': Math.abs(naive * speed).toExponential(2),
    'Kahan error (s)': kahan.toExponential(2),
    'one rounding step (s)': (exact * Number.EPSILON).toExponential(2),
  })
  assert.ok(
    Math.abs(kahan) <= exact * Number.EPSILON,
    `Kahan clock drifted by ${kahan} s after ${mark} years`,
  )
}
console.table(rows)
console.log('Kahan clock stays within one rounding step of ticks / 60.')
