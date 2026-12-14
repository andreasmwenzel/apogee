import test from 'node:test'
import assert from 'node:assert/strict'
import { ascent } from '../src/ascent/flight.js'
import { createSession } from '../src/flight/session.js'
import { measure } from '../src/flight/sim.js'

function run(level, act) {
  const game = ascent({}, level)
  game.ignite()
  for (let i = 0; i < 60 * 430 && !game.result; i++) {
    if (game.s.f) act(game, game.guidance())
    game.tick()
  }
  return game.result
}

test('All three ascent routes hand off a recoverable, unpowered, stable orbit', () => {
  for (const level of [0, 1, 2]) {
    const result = run(level, (g, { target, start, dv }) => {
      g.controls.angle = target
      if (g.canStage()) g.stage()
      if (g.phase === 'coast' && start <= 0) g.controls.burn = true
      if (g.phase === 'burn' && dv < 1) g.controls.burn = false
    })
    assert.equal(result.success, true, result.detail)
    assert.ok(result.score >= 90)
    const restored = createSession({ checkpoint: result.checkpoint })
    const f = restored.state.f
    assert.equal(f.throttle, 0)
    assert.equal(f.thrust, 0)
    assert.ok(f.orbit)
    assert.ok(measure(f).pe > f.b.H)
    assert.ok(Math.abs(measure(f).ap - [70000, 100000, 135000][level]) < 2000)
    for (let i = 0; i < 600; i++) restored.tick()
    assert.ok(f.orbit)
  }
})
test('Ignoring pitch commands aborts the launch with a recovery hint', () => {
  const result = run(0, () => {})
  assert.equal(result.success, false)
  assert.match(result.detail, /Pitch east/)
  assert.equal(result.checkpoint, undefined)
})
test('Holding the insertion burn past the speed band overshoots', () => {
  const result = run(0, (g, { target, start }) => {
    g.controls.angle = target
    if (g.canStage()) g.stage()
    if (g.phase === 'coast' && start <= 0) g.controls.burn = true
  })
  assert.equal(result.success, false)
  assert.match(result.detail, /Cut thrust/)
})
