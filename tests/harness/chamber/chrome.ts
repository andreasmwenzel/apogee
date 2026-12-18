import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { launchChrome, localServerURL } from '../../browser-helpers.ts'
import { required } from '../../../src/required.ts'
const server = await createServer({ configFile: false, server: { port: 0, host: '127.0.0.1' } })
await server.listen()
const browser = await launchChrome('canvas')
try {
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.goto(localServerURL(required(server.httpServer)) + '/tests/harness/chamber/')
  await page.getByText('Run', { exact: true }).click()
  await page.locator('#events button').first().waitFor()
  await page.locator('#events button').first().click()
  assert.equal(await page.locator('#play').textContent(), 'Run')
  await page.getByText('Rupture', { exact: true }).click()
  await page.locator('#time').fill('150')
  assert.match(await page.locator('#metrics').innerText(), /Bodies 4/)
  assert.match(await page.locator('#loads').innerText(), /Bend .*kN·m/)
  await page
    .getByText(/SEPARATION/)
    .first()
    .click()
  assert.equal(await page.getByText(/fracture work.*SEPARATION/).count(), 2)
  if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true })
  await page.getByLabel('Allow separation').uncheck()
  await page.locator('#time').fill('150')
  assert.match(await page.locator('#metrics').innerText(), /Bodies 2/)
  await page.getByLabel('Target B').selectOption('Surface')
  await page.getByLabel(/Gravity/).fill('9.81')
  await page.getByLabel(/Gravity/).press('Tab')
  await page.locator('#step').click()
  assert.equal(await page.locator('#time').inputValue(), '1')
  await page.locator('#reset').click()
  assert.equal(await page.locator('#time').inputValue(), '0')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
