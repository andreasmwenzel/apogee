import { loadFlight } from './harness/load-flight.ts'
import { parkingOrbit } from './harness/orbits.ts'
import { launchChrome } from './browser-helpers.ts'
import { assemble } from './vehicle.ts'
import { pathToFileURL } from 'node:url'
const b = await launchChrome('webgl')
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 800 } })
  p.on('pageerror', (e) => {
    throw e
  })
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text())
  })
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  const shot = async (name: string) => {
    await p.waitForTimeout(550)
    await p.screenshot({ path: '/tmp/' + name + '.jpg', quality: 90 })
  }
  const click = (a: string) =>
    p
      .locator('[data-do="' + a + '"]:visible')
      .first()
      .click({ timeout: 12000 })
  await shot('pad3')
  await click('build')
  await shot('build3')
  await click('category-utility')
  await click('fit-utility-relay-dish')
  await shot('accessory')
  await click('map')
  await shot('map3')
  await click('near')
  await p.waitForTimeout(1000)
  await shot('near3')
  await click('pad')
  for (const key of ['flightPlan', 'acceptPlan', 'stage']) await click(key)
  await p.waitForSelector('#pitch', { timeout: 10000 })
  await shot('fly3')
  for (let i = 0; i < 3; i++) await p.keyboard.press('t')
  await p.waitForTimeout(5800)
  await shot('mid3')
  await click('revert')
  await click('restoreLaunch')
  await p.locator('dialog[open]').waitFor({ state: 'hidden' })
  await loadFlight(p, parkingOrbit())
  await shot('orbit3')
  await click('map')
  await shot('path3')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('mm3')
  await click('pad')
  await shot('mf3')
  await click('tracking')
  await click('spaceCenter')
  await click('build')
  await shot('mb3')
} finally {
  await b.close()
}
