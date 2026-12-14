import { design } from '../src/vehicle/parts.js'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sirv from 'sirv'
import { serveFleet } from '../server/fleet.js'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] })
const server = createServer(sirv('dist'))
serveFleet(server)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/?mode=campaign'
try {
  const observer = await browser.newPage()
  await observer.goto(url)
  await observer
    .locator('.deckPilots')
    .getByText(/1 online/)
    .waitFor()
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    let callbacks = [],
      now
    window.requestAnimationFrame = (fn) => callbacks.push(fn)
    window.advance = () => {
      now ??= performance.now()
      now += 125
      const queue = callbacks
      callbacks = []
      for (const cb of queue) cb(now)
    }
  })
  await page.addInitScript(
    (c) => localStorage.setItem('apogee-v1', JSON.stringify({ config: c, name: 'Academy' })),
    design(),
  )
  await page.goto(url)
  await page.evaluate(() => advance())
  await observer
    .locator('.deckPilots')
    .getByText(/2 online/)
    .waitFor()
  await page.evaluate(() => document.querySelector('[data-play]').click())
  await page.waitForSelector('.ascentHUD', { state: 'attached' })
  const log = await page.evaluate(() => {
    const hud = document.querySelector('.ascentHUD')
    const event = (key, pressed) =>
      window.dispatchEvent(
        new KeyboardEvent(pressed ? 'keydown' : 'keyup', { key, bubbles: true, cancelable: true }),
      )
    const tap = (key) => {
      event(key, true)
      event(key, false)
    }
    const phases = new Set()
    advance()
    tap(' ')
    let steering = false,
      burn = false
    for (let i = 0; i < 700 && hud.isConnected; i++) {
      const phase = hud.dataset.phase
      phases.add(phase)
      if (hud.classList.contains('a-stage')) tap(' ')
      else if (phase === 'climb') {
        const target = parseFloat(hud.querySelector('.a-status').textContent.split('/')[1])
        const actual = parseFloat(hud.querySelector('.a-labels b').textContent)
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
  await page.evaluate(() => {
    advance()
  })
  await observer.getByText(/Room leader/).waitFor({ timeout: 5000 })
  await observer.getByText('Free flight', { exact: true }).click()
  await observer.locator('[data-do=map]:visible').first().click()
  await observer.locator('.fleetRoster button').waitFor({ timeout: 5000 })
  await page.evaluate(() => {
    document.querySelector('.continueOrbit').click()
    advance()
  })
  assert.equal(await page.locator('#phase').innerText(), 'Terra / In orbit')
  assert.deepEqual(errors, [])
  console.log('Campaign ascent and orbit handoff passed with keyboard controls at 8 FPS')
} finally {
  await browser.close()
  server.close()
}
