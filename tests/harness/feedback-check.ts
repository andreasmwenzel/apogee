import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { required } from '../../src/required.ts'
import { launchChrome, localServerURL } from '../browser-helpers.ts'
import { benchmark, run } from './feedback.ts'

for (const size of [10, 100, 500, 1000]) {
  for (const speed of [700, 1350, 1600]) {
    for (const level of ['rigid', 'flex', 'thermal', 'linked'] as const) {
      const reference = run(size, level, 'part', 60, speed)
      assert.ok(Number.isFinite(reference.angle))
      const fast = run(size, level, 'moments', 60, speed)
      assert.equal(fast.failures, reference.failures)
      assert.equal(fast.used, reference.used)
      assert.ok(Math.abs(fast.angle - reference.angle) < 1e-9)
      for (const layout of ['part', 'system', 'hybrid'] as const)
        for (const reverse of [false, true])
          assert.deepEqual(run(size, level, layout, 60, speed, false, reverse), reference)
    }
  }
}
const primary = run(10, 'linked', 'part', 60, 1350)
const redundant = run(10, 'linked', 'part', 60, 1350, true)
assert.equal(primary.firstLoss, redundant.firstLoss)
assert.ok(!primary.powered && redundant.powered && primary.used < redundant.used)
console.log({ primary, redundant })
const frequencies = [60, 120, 240]
const boundaries = []
let largest = 0
for (let speed = 1200; speed <= 1500; speed++) {
  const results = frequencies.map((hz) => run(10, 'linked', 'part', hz, speed))
  const counts = results.map((r) => r.failures)
  if (new Set(counts).size > 1) boundaries.push({ speed, counts })
  largest = Math.max(largest, (Math.abs(results[0].angle - results[2].angle) * 180) / Math.PI)
}
console.log(JSON.stringify({ frequencies, boundaries, maxPitchDifferenceDegrees: largest }))
// A borderline third root also carries the backup feed. Sample the
// neighborhood even if a future integrator moves the primary boundary.
for (const hz of [60, 120, 240, 480, 960]) {
  const result = run(10, 'linked', 'part', hz, 1403, true)
  console.log({
    backup: true,
    hz,
    used: result.used,
    powered: result.powered,
    damage: result.states[0].damage,
  })
}
for (const { speed } of boundaries) {
  for (const hz of [60, 240, 960]) {
    const result = run(10, 'linked', 'part', hz, speed)
    console.log({ speed, hz, damage: result.states.map((s) => s.damage), powered: result.powered })
  }
}
assert.ok(largest < 1)

async function desktop() {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false },
    logLevel: 'error',
  })
  try {
    await server.listen()
    const browser = await launchChrome('canvas')
    try {
      const page = await browser.newPage()
      await page.goto(new URL('/tests/harness/feedback.ts', localServerURL(required(server.httpServer))).href)
      return await page.evaluate(async () => {
        const module = await import('./feedback.ts')
        return module.benchmark()
      })
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}
console.log(JSON.stringify(process.argv.includes('--chrome') ? await desktop() : benchmark()))
