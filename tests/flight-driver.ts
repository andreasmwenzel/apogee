import type { Page } from 'playwright'

type Step = string | number
type Timing = 'frames' | 'milliseconds'

declare global {
  interface Window {
    flightDriver?: {
      advance: (frames?: number, ms?: number) => void
      run: (steps: Step[]) => void
    }
    fly?: (ms: number, keys?: string) => void
  }
}

// Install before navigation so reloads also run on the controlled clock.
// Simulation tests count frames. Camera tests specify a single frame's
// duration in milliseconds so even a zero-duration redraw is meaningful.
export async function installFlightDriver(
  page: Page,
  {
    timing = 'frames',
    frameMs = 250,
    first = false,
  }: { timing?: Timing; frameMs?: number; first?: boolean } = {},
) {
  await page.addInitScript(
    ({ timing, frameMs, first }) => {
      let pending: FrameRequestCallback[] = []
      let now: number | undefined
      window.requestAnimationFrame = (fn) => pending.push(fn)
      function advance(frames = 1, ms = frameMs) {
        now ??= performance.now()
        for (let i = 0; i < frames; i++) {
          now += ms
          const batch = pending
          pending = []
          for (const fn of batch) fn(now)
        }
      }
      function run(steps: Step[]) {
        for (const step of steps) {
          if (typeof step === 'number') {
            if (timing === 'frames') advance(step)
            else advance(1, step)
            continue
          }
          const root = first ? document : (document.querySelector('dialog[open]') ?? document)
          const selector = step.startsWith('.') ? step : '[data-do="' + step + '"]'
          const btn = first
            ? root.querySelector(selector)
            : [...root.querySelectorAll(selector)].find((b) => b.getClientRects().length)
          if (!(btn instanceof HTMLElement) || btn.matches(':disabled')) {
            throw Error(step + ' unavailable ' + document.body.innerText.slice(-500))
          }
          btn.click()
        }
      }
      window.flightDriver = { advance, run }
    },
    { timing, frameMs, first },
  )

  return async (...steps: Step[]) => {
    await page.locator('body[data-view]').waitFor({ state: 'attached' })
    return page.evaluate((steps) => {
      if (!window.flightDriver) throw Error('Test clock missing')
      window.flightDriver.run(steps)
    }, steps)
  }
}

// Pass the clock explicitly to callbacks that must perform actions and
// advance frames in one page turn. Acquire a new handle after navigation.
export function flightClock(page: Page) {
  return page.evaluateHandle(() => {
    if (window.flightDriver) return window.flightDriver.advance
    const fly = window.fly
    if (!fly) throw Error('Test clock missing')
    return (frames = 1, ms = 250) => fly(frames * ms)
  })
}
