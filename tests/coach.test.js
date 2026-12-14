import test from 'node:test'
import assert from 'node:assert/strict'
import { impactAdvice, manualCue, pitchGuide, trackAscent } from '../src/flight/coach.js'
import { measure, stage, start, step, system } from '../src/flight/sim.js'
import { design } from '../src/vehicle/parts.js'

function launch(target = 1) {
  const f = start(system(1, true), 2, design({ target }), false)
  trackAscent(f)
  return f
}
function fly(f, steer = 0) {
  step(f, 1 / 60, steer)
  trackAscent(f)
}

test('an engine cut after clearing the pad gets a cutoff debrief even above 500 m', () => {
  const f = launch()
  while (f.t < 12) fly(f)
  f.throttle = 0
  fly(f)
  assert.match(manualCue(f, measure(f)).prompt, /Restore thrust/)
  while (!f.end && f.t < 120) fly(f)
  assert.ok(f.peak > 500)
  assert.match(impactAdvice(f), /cut thrust at .* m.*67.2 km/)
})

test('an impact after dropping live boosters identifies lost fuel', () => {
  const f = launch()
  while (f.t < 10) fly(f)
  stage(f)
  trackAscent(f)
  while (!f.end && f.t < 120) fly(f, 1)
  assert.match(impactAdvice(f), /dropped a stage with .*% fuel/)
})

test('following manual cues reaches a stable orbit at all three plan heights', () => {
  for (const target of [1, 1.5, 2]) {
    const f = launch(target)
    const instructions = new Set()
    // Read the instruments and act every 200 ms, like tapping the pitch buttons.
    for (let i = 0; i < 1800 && !f.end && !f.orbit; i++) {
      const cue = manualCue(f, measure(f))
      instructions.add(cue.title)
      if (cue.title === 'Cut thrust') f.throttle = 0
      if (cue.title === 'Burn east') f.throttle = 1
      if (cue.title === 'Stage now') stage(f)
      const steer = cue.pitch === undefined ? 0 : pitchGuide(f, cue.pitch).steer
      for (let j = 0; j < 12; j++) fly(f, steer)
    }
    assert.equal(f.orbit, true)
    assert.ok(Math.abs(f.peak - 67200 * target) < 3000)
    assert.ok(instructions.has('Coast east'))
    if (target === 2) assert.ok(instructions.has('Stage now'))
    assert.equal(manualCue(f, measure(f)), undefined)
    assert.equal(impactAdvice(f), undefined)
  }
})
