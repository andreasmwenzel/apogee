import { loadFlight } from './harness/load-flight.ts'
import { parkingOrbit } from './harness/orbits.ts'
import { localServerURL, launchChrome } from './browser-helpers.ts'
import { assemble } from './vehicle.ts'
import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await launchChrome('canvas')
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
  await pilot.goto(localServerURL(server.httpServer) + '/?mode=sandbox')
  await assemble(pilot)
  await click(pilot, 'room')
  await pilot.getByLabel('Room code').fill('test-flight')
  await pilot.getByLabel('Room code').press('Enter')
  await pilot.getByText(/1 online · test-flight/).waitFor()
  await click(pilot, 'newRoom')
  await pilot.getByText(/1 online · [0-9]/).waitFor()
  const link = await pilot.getByLabel('Invite link', { exact: true }).inputValue()
  assert.ok(!new URL(link).searchParams.has('scale'))
  await observer.goto(link)
  await assemble(observer)
  await pilot.getByText(/2 online · [0-9]/).waitFor()
  await click(pilot, 'close')
  await click(observer, 'map')
  async function launch(page: Page) {
    await loadFlight(page, parkingOrbit())
    await page.locator('#clock').waitFor()
  }
  await launch(pilot)
  const peer = observer.locator('.fleetRoster button')
  // Assisted climbs run at 4× physics warp in real time.
  await peer.waitFor({ timeout: 120000 })
  await click(pilot, 'pause')
  await peer.click()
  await observer.getByText(/Live orbit · Paused/).waitFor()
  assert.match(await observer.locator('.objectData').innerText(), /Periapsis/)
  await click(observer, 'pad')
  await launch(observer)
  await observer.getByText(/In sync · \+15 science/).waitFor({ timeout: 120000 })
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
  await server.close()
}
