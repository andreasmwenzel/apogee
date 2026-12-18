import assert from 'node:assert/strict'
import { preview } from 'vite'
import type { Page } from 'playwright'
import { launchChrome, localServerURL } from './browser-helpers.ts'
import { design, starter } from '../src/vehicle/parts.ts'
import { assemble } from './vehicle.ts'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await launchChrome(process.argv.includes('--gl') ? 'webgl' : 'canvas')
try {
  const host = await browser.newPage(),
    guest = await browser.newPage()
  const errors: string[] = []
  for (const p of [host, guest]) {
    p.setDefaultTimeout(30000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.stack)
    })
  }
  const click = (p: Page, a: string) =>
    p
      .locator('[data-do="' + a + '"]:visible')
      .first()
      .click()
  const saves = (p: Page) => p.evaluate(() => JSON.stringify(localStorage))
  await host.goto(localServerURL(server.httpServer) + '/?mode=sandbox')
  await assemble(host)
  await click(host, 'room')
  const profile = await host.evaluate(() => localStorage.getItem('apogee-v1'))
  await host.getByText('Start shared flight', { exact: true }).click()
  await host.waitForURL(/mission=/)
  const saved = await saves(host)
  assert.equal(await host.evaluate(() => localStorage.getItem('apogee-v1')), profile)
  await click(host, 'room')
  await host.getByText(/P1 · Host · 1 online/).waitFor()
  const invite = await host.getByLabel('Invite link', { exact: true }).inputValue()
  await guest.goto(invite)
  await assemble(guest)
  await host.getByText(/2 online/).waitFor()
  await click(guest, 'room')
  await guest.getByText(/Terra · Pad 2/).waitFor()
  await click(guest, 'crewReady')
  await host.getByText(/P2 · Pad 2 · Ready/).waitFor()
  if (!process.argv.includes('--gl')) {
    await click(guest, 'close')
    await click(guest, 'build')
    await host.getByText(/P2 · Pad 2 · Preparing/).waitFor()
    await click(guest, 'pad')
    await click(guest, 'room')
    await click(guest, 'crewReady')
    await host.getByText(/P2 · Pad 2 · Ready/).waitFor()
  }
  await click(host, 'crewReady')
  await guest.getByText(/P1 · Host · Pad 1 · Ready/).waitFor()
  assert.equal(await guest.locator('[data-do=crewLaunch]').count(), 0)
  await click(guest, 'close')
  if (process.env.COOP_SHOT) await guest.screenshot({ path: process.env.COOP_SHOT + '.pads.png' })
  await click(host, 'crewLaunch')
  await host.locator('#clock').waitFor()
  await guest.locator('#clock').waitFor()
  await host
    .locator('.crewTrack')
    .filter({ hasText: /P2.*Powered/ })
    .waitFor()
  await guest
    .locator('.crewTrack')
    .filter({ hasText: /P1.*Powered/ })
    .waitFor()
  for (const page of [host, guest]) {
    await page.keyboard.press('F3')
    await page.locator('.debugPanel summary').click()
  }
  const kick = (page: Page) => page.getByRole('slider', { name: /Ejection/ })
  assert.ok(await kick(guest).isDisabled())
  await kick(host).fill('8')
  await guest.locator('.debugPanel').getByText('8.00', { exact: true }).waitFor()
  if (process.env.COOP_SHOT) await host.screenshot({ path: process.env.COOP_SHOT + '.physics.png' })
  await host.getByText('Reset impact defaults').click()
  await guest.locator('.debugPanel').getByText('5.00', { exact: true }).waitFor()
  for (const page of [host, guest]) await page.keyboard.press('F3')
  await host.locator('#tag-crew-2:visible').waitFor()
  await click(host, 'camera-crew-2')
  await host.locator('[data-do=camera-crew-2][aria-pressed=true]').waitFor()
  await click(host, 'crewTags')
  assert.equal(await host.locator('.pilotTag').count(), 0)
  await click(host, 'crewTags')
  await click(host, 'camera-group')
  await click(host, 'warpUp')
  await guest.getByTitle('Host controls time').filter({ hasText: '2×' }).first().waitFor()
  await guest.keyboard.press('x')
  await host
    .locator('.crewTrack')
    .filter({ hasText: /Coasting/ })
    .waitFor()
  await host
    .locator('#phase')
    .filter({ hasText: /Powered/ })
    .waitFor()
  if (process.env.COOP_SHOT) await host.screenshot({ path: process.env.COOP_SHOT })
  await click(host, 'map')
  await host.locator('body[data-view=map]').waitFor()
  await click(host, 'room')
  await host.locator('.crewPilot').filter({ hasText: /P2/ }).waitFor()
  await click(host, 'close')
  await click(host, 'pad')
  assert.equal(await saves(host), saved)
  await click(host, 'stage')
  await host.locator('#clock').waitFor()
  await host.close()
  await guest.locator('[data-do=warpUp]:visible').first().waitFor()
  await click(guest, 'room')
  await guest.getByText(/P2 · Host · 1 online/).waitFor()
  await click(guest, 'crewRetire')
  await guest.locator('body:not(.flying)').waitFor()
  if (!process.argv.includes('--gl')) {
    await guest.evaluate((config) => {
      localStorage.setItem(
        'apogee-v1',
        JSON.stringify({ career: true, workshops: { career: { config, manual: true, location: 'pad' } } }),
      )
    }, design(starter))
    await guest.goto(localServerURL(server.httpServer) + '/?mode=career')
    await click(guest, 'room')
    await guest.getByText('Start shared flight', { exact: true }).click()
    await guest.waitForURL(/mission=/)
    await click(guest, 'room')
    await guest.getByText(/P1 · Host · 1 online/).waitFor()
    assert.ok(!(await guest.getByLabel('Invite link', { exact: true }).inputValue()).includes('#career'))
    await click(guest, 'close')
    await click(guest, 'stage')
    await guest.locator('#clock').waitFor()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Shared flight passed · two launches, live tracks, host clock, throttle, map, save isolation and succession',
  )
} finally {
  await browser.close()
  await server.close()
}
