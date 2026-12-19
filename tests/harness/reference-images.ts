// Recapture the design references in docs/design from the current build.
// npm run build && node tests/harness/reference-images.ts [output directory]
// Every capture uses WebGL and the reference vehicle with a stage parachute.
import { pathToFileURL } from 'node:url'
import type { Browser } from 'playwright'
import { launchChrome, collectErrors } from '../browser-helpers.ts'
import { installFlightDriver, flightClock } from '../flight-driver.ts'
import { referenceStack } from '../vehicle.ts'

const out = process.argv[2] ?? 'docs/design'
const game = pathToFileURL('dist/Apogee.html').href + '?mode=sandbox'
const vehicle = [...referenceStack, 'addPack']

async function open(browser: Browser, width: number, height: number, deviceScaleFactor: number) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor,
    offline: true,
  })
  collectErrors(page, 'page')
  const run = await installFlightDriver(page, { first: true })
  await page.goto(game)
  // The startup screen fades on the page clock, so keep advancing frames until it leaves.
  for (let n = 0; await page.locator('#startup').count(); n++) {
    if (n > 100) throw Error('Startup screen stayed open')
    await run(4)
    await page.waitForTimeout(100)
  }
  return { page, run }
}

// Fly the reference ascent to about 28 km with boosters still attached.
async function ascend(browser: Browser, width: number, height: number, deviceScaleFactor: number) {
  const { page, run } = await open(browser, width, height, deviceScaleFactor)
  await run(...vehicle, 'pad', 4)
  await page.waitForTimeout(1000)
  const clock = await flightClock(page)
  await run('stage', 'warp', 'warp', 'warp')
  await clock.evaluate((advance) => advance(70))
  return { page, run }
}

const browser = await launchChrome('webgl')
try {
  // Assembly: 1600 × 900 with the boosters category open and the whole vehicle in view.
  const { page: vab, run } = await open(browser, 1600, 900, 2)
  await run(...vehicle, 'category-boost', 'name')
  await vab.locator('dialog[open] input').fill('Meridian I')
  await vab.keyboard.press('Enter')
  await vab.waitForTimeout(1500)
  const zoom = vab.locator('[data-do=resetZoom].zoom')
  while (parseFloat(await zoom.innerText()) > 0.5) {
    await vab.locator('[data-do=out]:visible').click()
    await run(2)
  }
  await run(8)
  await vab.screenshot({ path: out + '/vab.png', scale: 'css' })

  // Part popover: the upper tank at twice the resolution, cropped around the part and its menu.
  await vab.locator('[data-do=inspectParts]').click()
  const panel = vab.locator('.partInspector')
  for (let n = 0; (await panel.getAttribute('data-part', { timeout: 1000 }).catch(() => null)) !== '1'; n++) {
    if (n > 24) throw Error('Cannot reach the Meridian tank')
    await vab.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })
    await vab.keyboard.press('g')
    await run(2)
  }
  const box = await panel.boundingBox()
  if (!box) throw Error('Popover hidden')
  await vab.screenshot({
    path: out + '/part-popovers.png',
    clip: {
      x: box.x - 280,
      y: box.y - 230,
      width: box.width + 340,
      height: box.height + 290,
    },
  })
  await vab.close()

  // Flight: oblique ascent view at 1600 × 900.
  const { page: flight, run: fly } = await ascend(browser, 1600, 900, 1)
  await flight.mouse.move(900, 300)
  await flight.mouse.down()
  await flight.mouse.move(700, 330, { steps: 5 })
  await flight.mouse.up()
  await fly(2)
  await flight.screenshot({ path: out + '/flight.png' })
  await flight.close()

  // Staging: a smaller window at twice the resolution keeps SwiftShader within the screenshot timeout.
  const { page: staging, run: stage } = await ascend(browser, 1000, 700, 2)
  await staging.locator('[data-do=stageList]').click()
  await stage(2)
  await staging.screenshot({
    path: out + '/staging.png',
    clip: { x: 420, y: 190, width: 580, height: 510 },
  })
  await staging.close()
} finally {
  await browser.close()
}
