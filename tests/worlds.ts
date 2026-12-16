import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { Page } from 'playwright'
import sirv from 'sirv'
import { serveWorlds } from '../server/worlds.ts'
import { serveFleet } from '../server/fleet.ts'
import { collectErrors, launchChrome, localServerURL } from './browser-helpers.ts'
import { assemble } from './vehicle.ts'

const server = createServer(sirv('dist'))
serveFleet(server)
serveWorlds(server, ':memory:')
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const renderer = process.argv.includes('--gl') ? 'webgl' : 'canvas'
const browser = await launchChrome(renderer)
const host = await browser.newPage({ viewport: { width: 1024, height: 700 } })
const guest = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = [collectErrors(host, 'page'), collectErrors(guest, 'page')]
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => button(p, name).click()
const open = (p: Page) => click(p, 'Worlds')
const shot = async (p: Page, name: string) => {
  if (process.env.WORLD_SHOTS) await p.screenshot({ path: '/tmp/apogee-' + name + '.png' })
}
async function login(page: Page, name: string) {
  await page.getByLabel('Callsign', { exact: true }).fill(name)
  await click(page, 'Continue')
  await page.getByLabel('World name').waitFor()
}
host.setDefaultTimeout(25000)
guest.setDefaultTimeout(25000)
try {
  await host.goto(localServerURL(server))
  await open(host)
  await login(host, 'Mariner')
  await shot(host, 'lobby')
  await host.getByLabel('World name').fill('Solstice')
  await click(host, 'Create world')
  await click(host, 'Crew')
  await click(host, 'Start hosting')
  const link = await host.getByLabel('Session invite').inputValue()
  await guest.goto(link)
  await login(guest, 'Aurora')
  await click(guest, 'Join')
  await guest.getByText(/Waiting for the host/).waitFor()
  await shot(guest, 'visitor')
  await click(host, 'Allow launches')
  await shot(host, 'crew')
  await click(guest, 'Open assembly')
  await assemble(guest)
  await click(guest, 'Launch')
  await guest.locator('#clock').waitFor()
  await click(host, 'Fleet')
  await host.getByLabel('Crew for Untitled').selectOption('luma')
  await click(host, 'Open assembly')
  await assemble(host)
  await click(host, 'Launch')
  await host.locator('#clock').waitFor()
  await click(host, 'Resume')
  await host.waitForFunction(() => {
    const t = document.querySelector('#clock')?.textContent
    return t && !/00:00:0[01]$/.test(t)
  })
  await click(host, 'Pause')
  await open(host)
  await open(guest)
  await host.locator('.w-speeds').getByText('Resume').waitFor()
  await guest.locator('.w-speeds').getByText('Paused').waitFor()
  assert.equal(
    await host.locator('.w-shell time').innerText(),
    await guest.locator('.w-shell time').innerText(),
  )
  assert.equal(await guest.locator('.w-row').count(), 2)
  await shot(host, 'fleet')
  await host.keyboard.press('Escape')
  await host.locator('[data-do=pause][aria-label=Resume]').waitFor()
  await open(host)
  await host.locator('.w-speeds').getByText('Resume').waitFor()
  await guest.getByText('Save blueprint').first().click()
  await guest.getByText(/Blueprint saved/).waitFor()
  await click(guest, 'Live map')
  await guest.locator('.fleetRoster button').waitFor({ state: 'attached' })
  await shot(guest, 'map')
  await click(host, 'History')
  await host.getByLabel('Checkpoint name').fill('Before burn')
  await click(host, 'Save checkpoint')
  await host.getByText('Before burn').waitFor()
  await click(host, 'Share flights with everyone')
  await click(host, 'Flight atlas')
  await host.getByLabel('World time', { exact: true }).waitFor()
  await host.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.atlas canvas')
    return canvas && canvas.width > 300 && !document.querySelector('.atlas')?.textContent?.includes('1970')
  })
  await shot(host, 'atlas')
  await host.locator('.atlas').getByRole('button', { name: 'Play', exact: true }).click()
  await click(host, 'Close atlas')
  await click(host, 'History')
  await button(host, 'Create branch').first().click()
  await click(host, 'Branch and exit')
  await guest.getByText(/host closed your session/).waitFor()
  await host.getByText(/Solstice · Branch/).click()
  await host.locator('.w-row').first().waitFor()
  assert.equal(await host.locator('.w-row').count(), 2)
  await click(host, 'Leave world')
  await host.reload()
  await host.getByText('Solstice', { exact: true }).click()
  await host.getByText('Leave controls · keep ship').waitFor()
  assert.deepEqual(errors, [[], []])
  console.log('Worlds · ' + renderer + ' passed')
} catch (error) {
  console.log(
    (await host.locator('body').innerText()).slice(-700),
    (await guest.locator('body').innerText()).slice(-600),
  )
  await shot(host, 'err')
  await shot(guest, 'err-guest')
  throw error
} finally {
  await browser.close()
  server.close()
}
