import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sirv from 'sirv'
import { serveFleet } from '../server/fleet.js'

const server = createServer(sirv('dist'))
serveFleet(server)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ args: ['--disable-webgl'] })
try {
  const pilot = await browser.newPage()
  const observer = await browser.newPage()
  const errors = []
  for (const page of [pilot, observer]) {
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
  }
  const click = (page, action) =>
    page
      .locator('[data-do="' + action + '"]:visible')
      .first()
      .click()
  await pilot.goto('http://127.0.0.1:' + server.address().port)
  await click(pilot, 'room')
  await click(pilot, 'newRoom')
  await pilot.getByText(/1 online · [0-9]/).waitFor()
  const link = await pilot.getByLabel('Invite link', { exact: true }).inputValue()
  await observer.goto(link)
  await pilot.getByText(/2 online · [0-9]/).waitFor()
  await click(pilot, 'close')
  await click(observer, 'map')
  await click(observer, 'previewPause')
  await click(pilot, 'launch')
  await pilot.locator('#clock').waitFor()
  await pilot.keyboard.press('t')
  await pilot.keyboard.press('t')
  await pilot.keyboard.press('t')
  const peer = observer.locator('.fleetRoster button')
  await peer.waitFor({ timeout: 25000 })
  await click(pilot, 'pause')
  await peer.click()
  await observer.getByText(/Live orbit · Paused/).waitFor()
  assert.match(await observer.locator('.objectData').innerText(), /Periapsis/)
  await click(pilot, 'pause')
  await pilot.keyboard.press('z')
  await peer.waitFor({ state: 'detached' })
  await observer.locator('.craftInfo').waitFor({ state: 'detached' })
  await pilot.keyboard.press('x')
  await peer.waitFor()
  await pilot.close()
  await peer.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('Invited pilot reached orbit, paused, burned, coasted and disconnected on a paused map')
} finally {
  await browser.close()
  server.close()
}
