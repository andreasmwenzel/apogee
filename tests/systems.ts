import assert from 'node:assert/strict'
import type { ServerResponse } from 'node:http'
import { collectErrors, launchChrome } from './browser-helpers.ts'
import { issued, origin, renewed, server } from './system-fixture.ts'

let stream: ServerResponse | undefined
server.on('request', (request, response) => {
  if (request.url === '/systems/events') stream = response
})
const browser = await launchChrome('canvas')
try {
  const desktop = await browser.newContext()
  const laptop = await desktop.newPage()
  const phone = await browser.newPage({ viewport: { width: 375, height: 730 } })
  const consoles = [laptop, phone].map((page) => collectErrors(page, 'page-and-console'))
  for (const page of [laptop, phone]) {
    page.setDefaultTimeout(7500)
    await page.goto(origin + '/login')
    await page.getByRole('link', { name: 'Solar systems' }).click()
    await page.getByLabel('Solar system name').waitFor()
  }
  issued[0].expires = Date.now() + 1000
  const before = Date.now()
  await laptop.getByLabel('Solar system name').fill('Ares')
  await laptop.getByRole('button', { name: 'Create solar system' }).click()
  await phone.getByRole('heading', { name: 'Ares' }).waitFor()
  assert.equal(renewed, 1)
  const stamp = await phone.locator('time').getAttribute('datetime')
  assert.ok(stamp && Date.parse(stamp) >= before && Date.parse(stamp) <= Date.now())
  await phone.getByRole('button', { name: 'New solar system' }).click()
  await phone.getByLabel('Solar system name').fill('Selene')
  await phone.getByLabel('Sandbox').check()
  await phone.getByRole('button', { name: 'Create solar system' }).click()
  await laptop.getByRole('heading', { name: 'Selene' }).waitFor()
  await laptop.getByRole('button', { name: /Ares/ }).click()
  await phone.getByRole('heading', { name: 'Ares' }).waitFor()
  // The last opened stream belongs to the phone. A clean EOF forces EventSource
  // to reconnect, including the login-bound Last-Event-ID.
  assert.ok(stream)
  stream.end()
  await phone.getByText('Reconnecting…').waitFor()
  await laptop.getByRole('button', { name: /Selene/ }).click()
  await phone.getByRole('heading', { name: 'Selene' }).waitFor()
  await laptop.getByRole('button', { name: /Ares/ }).click()
  await phone.getByRole('heading', { name: 'Ares' }).waitFor()
  await phone.reload()
  await phone.getByRole('heading', { name: 'Ares' }).waitFor()
  assert.equal(await phone.locator('time').getAttribute('datetime'), stamp)
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const tab = await desktop.newPage()
  await tab.goto(origin + '/systems')
  await tab.getByRole('heading', { name: 'Ares' }).waitFor()
  await laptop.getByRole('button', { name: 'Sign out' }).click()
  await tab.getByRole('link', { name: 'Sign in' }).waitFor({ timeout: 5000 })
  assert.equal((await laptop.request.get(origin + '/systems/events')).status(), 401)
  await phone.getByRole('button', { name: /Selene/ }).click()
  await phone.getByRole('heading', { name: 'Selene' }).waitFor()
  assert.deepEqual(consoles.flat(), [])
  console.log('Two devices, live creation and selection, token renewal, reload and sign-out passed.')
} finally {
  await browser.close()
  server.close()
}
