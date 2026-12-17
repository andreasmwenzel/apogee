import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { manualCue, pitchGuide, trackAscent } from '../../src/flight/coach.ts'
import { createSession } from '../../src/flight/session.ts'
import { isCheckpoint } from '../../src/flight/checkpoint.ts'
import { measure, stats } from '../../src/flight/sim.ts'
import { flightClock } from '../flight-driver.ts'

// Plan taps in a copy of the checkpoint. Only keyboard inputs and elapsed
// time go back to the browser, so the game flies the entire ascent manually.
export async function manualAscent(page: Page) {
  const clock = await flightClock(page)
  const raw = await page.evaluate(() => {
    window.flightDriver?.run(['warp', 'program', 'saveFlight', 'close'])
    return localStorage.getItem('apogee-flight-v1')
  })
  const saved: unknown = JSON.parse(raw ?? 'null')
  assert.ok(saved && typeof saved === 'object' && 'checkpoint' in saved)
  const { checkpoint } = saved
  assert.ok(isCheckpoint(checkpoint))
  const session = createSession({ checkpoint })
  const { f } = session.state
  assert.ok(f && !f.auto && !f.orbit)
  assert.equal(session.state.warp, 5)
  // At 5× warp, three 60 Hz ticks per input give a quarter second of flight.
  const inputs: { steer: number; key: string }[] = []
  let coast = false
  for (let i = 0; i < 1600 && !f.end && !f.orbit; i++) {
    const m = measure(f)
    let pitch: number | undefined
    let key = ''
    if (f.b.id === 2) {
      const cue = manualCue(f, m)
      assert.ok(cue)
      pitch = cue.pitch
      if (cue.title === 'Cut thrust') key = 'x'
      if (cue.title === 'Burn east') key = 'z'
      if (cue.title === 'Stage now' || cue.title === 'Ignition ready') key = ' '
    } else {
      // Selene has no atmosphere. Turn east during the coast to apoapsis.
      const { mass, thrust } = stats(f.stages)
      if (!coast && m.ap > 18000) {
        coast = true
        key = 'x'
      } else if (coast && !f.throttle && m.vr < (m.g * m.circular * mass) / (2 * thrust)) key = 'z'
      pitch = coast ? 90 : 0
    }
    if (key === ' ') session.dispatch({ type: 'stage' })
    else if (key) session.dispatch({ type: 'throttle', value: key === 'x' ? 0 : 1 })
    const steer = pitch === undefined ? 0 : pitchGuide(f, pitch).steer
    session.dispatch({ type: 'steer', value: steer })
    inputs.push({ steer, key })
    for (let j = 0; j < 3; j++) {
      session.tick()
      trackAscent(f)
    }
  }
  assert.ok(f.orbit, f.end ?? 'Failed to reach orbit around ' + f.b.name)
  await clock.evaluate((advance, inputs) => {
    const press = (key: string, down = true) =>
      document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }))
    function tap(key: string) {
      press(key)
      press(key, false)
    }
    let held = ''
    for (const { steer, key } of inputs) {
      if (key) tap(key)
      const next = steer < 0 ? 'a' : steer > 0 ? 'd' : ''
      if (next !== held) {
        if (held) press(held, false)
        if (next) press(next)
        held = next
      }
      advance(1, 50)
    }
    if (held) press(held, false)
    tap('x')
    tap('/')
    advance()
  }, inputs)
  assert.ok(await page.locator('[data-do=director]').isVisible(), await page.locator('body').innerText())
}
