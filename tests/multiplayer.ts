import { localServerURL } from './browser-helpers.ts'
import { assemble } from './vehicle.ts'
import assert from 'node:assert/strict'
import { chromium, type Page } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import sirv from 'sirv'
import { serveFleet } from '../server/fleet.ts'

const server = createServer(sirv('dist'))
serveFleet(server)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] })
try {
  const pilot = await browser.newPage()
  const observer = await browser.newPage()
  const errors: string[] = []
  for (const page of [pilot, observer]) {
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
  }
  const click = (page: Page, action: string) =>
    page
      .locator('[data-do="' + action + '"]:visible')
      .first()
      .click()
  await pilot.goto(localServerURL(server) + '/?mode=sandbox')
  await assemble(pilot)
  await click(pilot, 'room')
  await pilot.getByLabel('Room code').fill('test-flight')
  await pilot.getByLabel('Room code').press('Enter')
  await pilot.getByText(/1 online · test-flight/).waitFor()
  await click(pilot, 'newRoom')
  await pilot.getByText(/1 online · [0-9]/).waitFor()
  const link = await pilot.getByLabel('Invite link', { exact: true }).inputValue()
  await observer.addInitScript(() => localStorage.setItem('apogee-v1', JSON.stringify({ scale: 1.25 })))
  await observer.goto(link)
  await assemble(observer)
  await pilot.getByText(/2 online · [0-9]/).waitFor()
  await click(pilot, 'close')
  await click(observer, 'map')
  await click(observer, 'previewPause')
  async function launch(page: Page) {
    for (const key of ['flightPlan', 'pilot-assist', 'acceptPlan', 'launch']) await click(page, key)
    await page.locator('#clock').waitFor()
    for (let i = 0; i < 3; i++) await page.keyboard.press('t')
  }
  await launch(pilot)
  const peer = observer.locator('.fleetRoster button')
  await peer.waitFor({ timeout: 25000 })
  await click(pilot, 'pause')
  await peer.click()
  await observer.getByText(/Live orbit · Paused/).waitFor()
  assert.match(await observer.locator('.objectData').innerText(), /Periapsis/)
  await click(observer, 'pad')
  await launch(observer)
  await observer.getByText(/In sync · \+15 science/).waitFor({ timeout: 25000 })
  await click(observer, 'pause')
  await click(observer, 'map')
  await peer.click()
  await observer.getByText(/In sync · .*%/).waitFor()
  for (const page of [pilot, observer]) {
    await click(page, 'program')
    await page.locator('.objectives .done').getByText('In sync').waitFor()
    await click(page, 'close')
  }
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
