import type { Job } from '../src/campaign/types.ts'
import type { Design } from '../src/vehicle/parts.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contract, cargo } from '../src/campaign/contracts.ts'
import { records, routes, reserve, logResult } from '../src/campaign/record.ts'
import { design } from '../src/vehicle/parts.ts'
import { ascent } from '../src/ascent/flight.ts'
import * as dock from '../src/approach/flight.ts'
import * as land from '../src/descent/flight.ts'

// Exercise each optional objective using the actual stock stage masses and
// bonuses earned on this run. Pilot the final approaches at 10 commands/s.
function launch(level: number, config: Design, job: Job) {
  const game = ascent(config, level, job)
  game.ignite()
  for (let tick = 0; tick < 60 * 430 && !game.result; tick++) {
    if (game.s.f) {
      const { target, start, dv } = game.guidance()
      game.controls.angle = target
      if (game.canStage()) game.stage()
      if (game.phase === 'coast' && start <= 0) game.controls.burn = true
      if (game.phase === 'burn' && dv < 1) game.controls.burn = false
    }
    game.tick()
  }
  return game.result
}
function capture(level: number, bonus: number, job: Job) {
  const f = dock.approach(level, bonus, job)
  // Coast to the moving port, allowing for lateral stopping distance.
  const steer = (x: number, v: number) =>
    Math.abs(x - (v * Math.abs(v)) / 9) > 0.12 ? Math.sign(x - (v * Math.abs(v)) / 9) : 0
  let result
  for (let i = 0; i < 1000 && !result; i++) {
    const a = dock.alignment(f)
    const axes = {
      x: steer(a.dx, f.vx),
      y: steer(a.dy, f.vy),
      z: f.range < a.brake + 1.1 && !a.safe ? -1 : f.t < 0.55 ? 1 : 0,
    }
    for (let j = 0; j < 12 && !result; j++) result = dock.advance(f, axes, 1 / 120)
  }
  return result
}
function touchdown(level: number, bonus: number, job: Job) {
  const moon = land.approach(level, bonus, job)
  moon.phase = 'flying'
  let brake = false
  for (let i = 0; i < 500 && !moon.result; i++) {
    brake ||= land.ignition(moon) < 0.38
    const err = land.projectedX(moon, land.impactTime(moon))
    const steer = Math.abs(err) < 0.4 ? 0 : -Math.sign(err)
    for (let j = 0; j < 12 && !moon.result; j++) land.advance(moon, steer, brake, 1 / 120)
  }
  return moon.result
}
for (const [level, name] of routes.entries())
  for (const mode of [1, 2]) {
    await test(name + ' ' + cargo[mode] + ' objectives can all be met in one stock expedition', () => {
      const log = records(),
        config = design()
      for (const leg of [0, 1, 2]) {
        const index = level * 3 + leg
        const job = contract(index, mode, log[index].clears, config)
        const result =
          leg === 0
            ? launch(level, config, job)
            : (leg === 1 ? capture : touchdown)(level, reserve(log, index), job)
        assert.ok(result)
        assert.ok(result.success, result.detail)
        assert.ok(job.met(result), job.target + ' ' + JSON.stringify(result.stats))
        logResult(log, index, result)
      }
    })
  }

await test('cargo thresholds agree with the numbers pilots read back at the end of a flight', () => {
  const job = (index: number, mode: number) => contract(index, mode, 0, design())
  assert.equal(job(5, 1).met({ success: true, touchdown: { remaining: 0.128 } }), true)
  assert.equal(job(5, 1).met({ success: true, touchdown: { remaining: 0.124 } }), false)
  assert.equal(job(1, 1).met({ success: true, duration: 10.03 }), true)
  assert.equal(job(7, 2).met({ success: true, offset: 0.254 }), true)
  assert.equal(job(7, 2).met({ success: true, offset: 0.256 }), false)
})
