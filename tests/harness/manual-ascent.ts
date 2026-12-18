import { required } from '../../src/required.ts'
import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { clamp, rad, wrap } from '../../src/flight/orbital-math.ts'
import { createSession } from '../../src/flight/session.ts'
import { isCheckpoint } from '../../src/flight/checkpoint.ts'
import { measure, stats } from '../../src/flight/sim.ts'
import { flightClock } from '../flight-driver.ts'

// Plan taps in a copy of the checkpoint. Only keyboard inputs and elapsed
// time go back to the browser, so the game flies the entire ascent manually.
export async function manualAscent(page: Page) {
  const clock = await flightClock(page)
  const raw = await page.evaluate(() => {
    window.flightDriver?.run(['warpUp', 'warpUp', 'warpUp', 'program', 'saveFlight', 'close'])
    return localStorage.getItem('apogee-flight-v1')
  })
  const saved: unknown = JSON.parse(raw ?? 'null')
  assert.ok(saved && typeof saved === 'object' && 'checkpoint' in saved)
  const { checkpoint } = saved
  assert.ok(isCheckpoint(checkpoint))
  const session = createSession({ checkpoint })
  const inputs = flyAscent(session)
  await clock.evaluate((advance, inputs) => {
    const press = (key: string, down = true) =>
      document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true }))
    function tap(key: string) {
      press(key)
      press(key, false)
    }
    let held = ''
    for (let i = 0; i < inputs.length;) {
      const { steer, key } = inputs[i++]
      if (key) tap(key)
      const next = steer < 0 ? 'a' : steer > 0 ? 'd' : ''
      if (next !== held) {
        if (held) press(held, false)
        if (next) press(next)
        held = next
      }
      // Batch identical inputs up to the game's 250 ms frame limit.
      let ms = 50
      while (ms < 250 && inputs[i]?.steer === steer && !inputs[i].key) {
        i++
        ms += 50
      }
      advance(1, ms)
    }
    if (held) press(held, false)
    tap('x')
    tap('/')
    advance()
  }, inputs)
  assert.match(
    (await page.locator('#phase').allInnerTexts()).join(' '),
    /orbit/i,
    await page.locator('body').innerText(),
  )
}

export function flyAscent(session: ReturnType<typeof createSession>) {
  const inputs = attemptAscent(session)
  const f = required(session.state.f)
  assert.ok(f.orbit, f.end ?? 'Failed to reach orbit around ' + f.b.name)
  return inputs
}

export function attemptAscent(session: ReturnType<typeof createSession>) {
  const { f } = session.state
  assert.ok(f && !f.orbit)
  for (let i = 0; i < 3 && session.state.warp < 4; i++) session.dispatch({ type: 'warp', value: 'physicsUp' })
  assert.equal(session.state.warp, 4)
  // At 4× physics warp, three 60 Hz ticks per input give a fifth of a second of flight.
  const inputs: { steer: number; key: string }[] = []
  let coast = false
  for (let i = 0; i < 2000 && !f.end && !f.orbit; i++) {
    const m = measure(f)
    const { mass, thrust } = stats(f.stages)
    const target = f.b.id === 2 ? 67200 : 18000
    let key = ''
    let pitch = f.b.id === 2 ? 76 * clamp((m.alt - 1400) / (target * 0.4)) ** 0.78 : 0
    if (m.ap >= target) coast = true
    if (coast) {
      pitch = 90
      const fraction = clamp(m.vt / m.circular)
      const duration = (Math.max(0, m.circular - m.vt) * mass) / thrust
      const loss = (m.g * (1 - fraction) * (2 + fraction)) / 3
      if (m.vr > loss * duration + m.g) {
        if (f.throttle) key = 'x'
      } else if (!f.throttle) key = 'z'
    }
    if (f.stages[0].waiting || (!f.stages[0].fuel && f.stages.length > 1)) key = ' '
    if (key === ' ') session.dispatch({ type: 'stage' })
    else if (key) session.dispatch({ type: 'throttle', value: key === 'x' ? 0 : 1 })
    const projected = (wrap(f.pitch - Math.round(pitch) * rad) + f.rate / 2.3) / rad
    const steer = projected > 2 ? -1 : projected < -2 ? 1 : 0
    session.dispatch({ type: 'steer', value: steer })
    inputs.push({ steer, key })
    for (let j = 0; j < 3; j++) session.tick()
  }
  session.dispatch({ type: 'steer', value: 0 })
  session.dispatch({ type: 'throttle', value: 0 })
  session.dispatch({ type: 'warp', value: 1 })
  return inputs
}
