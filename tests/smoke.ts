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
await shot('pad')
await click('build')
await shot('build')
await click('map')
await shot('map')
await p.setViewportSize({ width: 390, height: 844 })
await shot('mmap')
await click('pad')
await shot('mpad')
await click('build')
await shot('mbuild')
await click('pad')
await p.setViewportSize({ width: 1366, height: 768 })
await shot('pad2')
for (const key of ['flightPlan', 'pilot-assist', 'acceptPlan', 'launch']) await click(key)
await p.waitForTimeout(4850)
await shot('fly')
await click('warp')
await click('warp')
await click('warp')
await p.waitForTimeout(3450)
await shot('mid')
await p.waitForTimeout(6500)
await shot('orbit')
await click('map')
await shot('flightmap')
await browser.close()
assert.deepEqual(errors, [])
