import { assemble } from './vehicle.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors: string[] = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (e) => {
  if (e.type() === 'error') console.error(e.text())
})
await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
await p.locator('#startup').waitFor({ state: 'detached' })
await assemble(p)
const shot = async (name: string) => {
  await p.waitForTimeout(350)
  await p.screenshot({ path: '/tmp/' + name + '.jpg', quality: 91 })
}
const click = (a: string) =>
  p
    .locator('[data-do="' + a + '"]')
    .first()
    .click({ timeout: 12000 })
for (const key of ['flightPlan', 'pilot-assist', 'acceptPlan', 'launch']) await click(key)
await p.waitForSelector('[data-do=warp]')
for (let i = 0; i < 3; i++) await click('warp')
await p.waitForSelector('[data-do=moons]')
await shot('terra-orbit')
await click('moons')
await shot('moons')
await click('transfer')
await shot('confirmation')
await click('depart')
await p.waitForTimeout(9200)
await shot('cruise')
await p.waitForSelector('[data-do=abort]', { state: 'detached', timeout: 45000 })
await shot('arrival')
await click('pad')
await shot('selene')
assert.equal(await p.locator('#phase').textContent(), 'Selene / In orbit')
await browser.close()
assert.deepEqual(errors, [])
