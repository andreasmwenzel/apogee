import { launchChrome } from './browser-helpers.ts'
import { openFlightView } from './vehicle.ts'
import assert from 'node:assert/strict'
const browser = await launchChrome('webgl')
try {
  const { page, errors, play } = await openFlightView(browser, 'no-preference', process.argv[2])
  const shot = (name: string) => page.screenshot({ path: '/tmp/day-' + name + '.jpg', quality: 92 })
  await play(0, 'build', 100)
  await shot('build')
  await play('flightPlan', 'storeDesign', 'ignite-1', 'rehearse', 100)
  assert.match(await page.locator('#flightPlan').innerText(), /below liftoff/)
  await play('recall-0', 'height-1.5', 'rehearse', 100)
  await shot('plan')
  assert.match(await page.locator('#flightPlan').innerText(), /Orbit established/)
  await play(
    'pilot-manual',
    'acceptPlan',
    'out',
    100,
    'launch',
    ...Array<number>(12).fill(250),
    ...Array<number>(8).fill(250),
    'cut',
  )
  assert.equal(await page.locator('.flightZoom .zoom').textContent(), '0.74×', 'ignition preserves zoom')
  for (let i = 0; i < 25; i++) {
    await play(250)
    if (await page.locator('.breaking').count()) break
  }
  await play(250)
  await shot('burst')
  await play(250, 250, 250)
  await shot('burst2')
  await play(...Array<number>(9).fill(250))
  await shot('results')
  console.log(errors, await page.locator('dialog').innerText())
  assert.deepEqual(errors, [])
  await play('revise', 100)
  assert.equal(await page.locator('body').getAttribute('data-view'), 'build')
  await play(
    'flightPlan',
    'pilot-assist',
    'acceptPlan',
    'launch',
    ...Array<number>(12).fill(250),
    'warp',
    'warp',
    'warp',
    ...Array<number>(46).fill(250),
  )
  await shot('revised')
  assert.match(await page.locator('#phase').innerText(), /In orbit/)
  assert.match(await page.locator('#alt').innerText(), /100/)
} finally {
  await browser.close()
}
