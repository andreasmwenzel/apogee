import { installFlightDriver, flightClock } from './flight-driver.ts'
import { localServerURL, launchChrome, collectErrors } from './browser-helpers.ts'
import { design } from '../src/vehicle/parts.ts'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sirv from 'sirv'
import { serveFleet } from '../server/fleet.ts'
import assert from 'node:assert/strict'

const browser = await launchChrome('canvas')
const server = createServer(sirv('dist'))
serveFleet(server)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = localServerURL(server) + '/?mode=campaign'
try {
  const observer = await browser.newPage()
  await observer.goto(url)
  await observer
    .locator('.deckPilots')
    .getByText(/1 online/)
    .waitFor()
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = collectErrors(page, 'page')
  const run = await installFlightDriver(page, { frameMs: 125 })
  await page.addInitScript(
    (c) => localStorage.setItem('apogee-v1', JSON.stringify({ config: c, name: 'Academy' })),
    design(),
  )
  await page.goto(url)
  const clock = await flightClock(page)
  await run(1)
  await observer
    .locator('.deckPilots')
    .getByText(/2 online/)
    .waitFor()
  await page.locator('[data-play]').dispatchEvent('click')
  await page.waitForSelector('.ascentHUD', { state: 'attached' })
  const log = await clock.evaluate(async (advance) => {
    const hud = document.querySelector('.ascentHUD')
    if (!(hud instanceof HTMLElement)) throw Error('Missing ascent HUD')
    const event = (key: string, pressed: boolean) =>
      window.dispatchEvent(
        new KeyboardEvent(pressed ? 'keydown' : 'keyup', { key, bubbles: true, cancelable: true }),
      )
    const tap = (key: string) => {
      event(key, true)
      event(key, false)
    }
    const phases = new Set<string>()
    advance()
    tap(' ')
    let steering = false,
      burn = false
    for (let i = 0; i < 700 && hud.isConnected; i++) {
      // Real animation callbacks yield to microtasks between frames. Let Svelte
      // publish the previous frame's pitch before the pilot reads its instruments.
      await Promise.resolve()
      const phase = hud.dataset.phase
      if (!phase) throw Error('Missing ascent phase')
      phases.add(phase)
      if (hud.classList.contains('a-stage')) tap(' ')
      else if (phase === 'climb') {
        const status = hud.querySelector('.a-status')
        const pitch = hud.querySelector('.a-labels b')
        if (!status || !pitch) throw Error('Missing pitch indicators')
        const target = parseFloat(status.textContent.split('/')[1])
        const actual = parseFloat(pitch.textContent)
        const right = target > actual + 1
        if (right !== steering) event('d', right)
        steering = right
      } else if (phase === 'coast' && !burn && hud.classList.contains('a-good')) {
        event(' ', true)
        burn = true
      } else if (phase === 'burn' && hud.classList.contains('a-good')) {
        event(' ', false)
      }
      advance()
      if (document.querySelector('[data-result]')) break
    }
    return { phases: [...phases], message: document.body.innerText.slice(-650) }
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(log.phases, ['ready', 'countdown', 'climb', 'coast', 'burn', 'end'], log.message)
  assert.equal(await page.locator('[data-result="success"]').count(), 1, log.message)
  await run(1)
  await observer.getByText(/Room leader/).waitFor({ timeout: 5000 })
  await observer.getByText('Free flight', { exact: true }).click()
  await observer.locator('[data-do=map]:visible').first().click()
  await observer.locator('.fleetRoster button').waitFor({ timeout: 5000 })
  await run('.continueOrbit', 1)
  assert.equal(await page.locator('#phase').innerText(), 'Terra / In orbit')
  assert.deepEqual(errors, [])
  console.log('Campaign ascent and orbit handoff passed with keyboard controls at 8 FPS')
} finally {
  await browser.close()
  server.close()
}
