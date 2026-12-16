import type { Approach, Alignment, Axes } from '../src/approach/flight.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approach, advance, alignment, ports } from '../src/approach/flight.ts'

function fly(f: Approach, pilot: (f: Approach, a: Alignment) => Axes) {
  let result
  for (let i = 0; i < 520 && !result; i++) {
    const command = pilot(f, alignment(f))
    for (let j = 0; j < 24 && !result; j++) result = advance(f, command, 1 / 120)
  }
  assert.ok(result)
  return result
}

await test('Sunward can be captured with two translation pulses and one braking burn', () => {
  const f = approach(0)
  const outcome = fly(f, (_, a) => ({
    x: Number(f.t < 1.5),
    y: Number(f.t < 0.55),
    z: a.safe || f.range > 5 ? 0 : -1,
  }))
  assert.ok(outcome.success)
  assert.ok(outcome.score >= 75)
})

await test('Missing, closing too fast and running out of time give distinct debriefs', () => {
  assert.equal(fly(approach(0), () => ({ x: 0, y: 0, z: 0 })).headline, 'Missed the collar')
  assert.equal(
    fly(approach(0), (f) => ({ x: Number(f.t < 1.5), y: Number(f.t < 0.55), z: 0 })).headline,
    'Hard contact',
  )
  assert.equal(fly(approach(0), () => ({ x: 0, y: 0, z: -1 })).headline, 'Transfer window closed')
})

for (const [level, port] of ports.entries()) {
  await test(port.name + ' can be captured by following the reticle at 5 inputs per second', () => {
    const f = approach(level)
    // Follow the drift marker and brake at four metres.
    const steer = (x: number, v: number) =>
      Math.abs(x - (v * Math.abs(v)) / 9) > 0.22 ? Math.sign(x - (v * Math.abs(v)) / 9) : 0
    const result = fly(f, (_, a) => ({
      x: steer(a.dx, f.vx),
      y: steer(a.dy, f.vy),
      z: f.range < 4 && !a.safe ? -1 : 0,
    }))
    assert.ok(result.success)
    assert.ok(f.fuel > 0 && f.fuel < port.fuel)
    assert.ok(approach(level, 1).fuel > port.fuel)
  })
}
