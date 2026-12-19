import { pathToFileURL } from 'node:url'
import { collectErrors } from './browser-helpers.ts'
import { installFlightDriver, flightClock } from './flight-driver.ts'
import type { Browser, Page } from 'playwright'
// Fit a pair and return to single placement for the next part.
export const boosterPair = (id: string) => [
  'category-boost',
  'symmetry',
  'fit-boost-' + id,
  'symmetry',
  'symmetry',
]
// Assemble the reference vehicle through the real controls for flight tests.
export const referenceStack = [
  'category-pod',
  'fit-pod-scout',
  'category-tank',
  'fit-tank-meridian',
  'category-engine',
  'fit-engine-meridian',
  'category-separator',
  'fit-separator-inline-separator',
  'category-tank',
  'fit-tank-t-64',
  'category-engine',
  'fit-engine-vector',
  ...boosterPair('twin-18'),
  'category-fins',
  'fit-fins-swept',
  'category-separator',
  'fit-separator-radial-separator',
]
export async function assemble(page: Page) {
  await page.locator('body[data-view]').waitFor()
  await page.evaluate(
    (actions) => {
      for (const action of actions) {
        const b = document.querySelector('#hud [data-do="' + action + '"]')
        if (!(b instanceof HTMLButtonElement) || b.disabled) throw Error('Cannot assemble ' + action)
        b.click()
      }
    },
    [...referenceStack, 'pad'],
  )
}

// Use the live instruments to time pod separation and deployment.
export async function returnFlight(page: Page) {
  await page.evaluate(() => {
    if (document.querySelector('[data-do=entry], .unpowered')) throw Error('Unexpected automatic recovery')
    for (let i = 0; i < 5 && !document.querySelector('.unpowered'); i++) {
      const stage = document.querySelector('#hud [data-do=stage]')
      if (!(stage instanceof HTMLButtonElement) || stage.disabled) throw Error('Stage unavailable')
      stage.click()
    }
    if (!document.querySelector('.unpowered')) throw Error('Pod still attached')
  })
  await waitForChuteWindow(page)
  await page
    .locator('[data-do=stage]')
    .first()
    .evaluate((button) => {
      if (!(button instanceof HTMLButtonElement)) throw Error('Missing staging control')
      button.click()
    })
}
export async function waitForChuteWindow(page: Page) {
  const clock = await flightClock(page)
  await clock.evaluate((advance) => {
    const warp = document.querySelector('#hud [data-do=warp]')
    if (!(warp instanceof HTMLButtonElement)) throw Error('Missing warp button')
    // Rails warp stops at the atmosphere. In air the warp button cycles
    // physics rates up to 4×.
    for (let i = 0; i < 2000; i++) {
      if (!warp.textContent.includes('4×') && !warp.textContent.includes('Warp')) warp.click()
      const speed = document.querySelector('#speed')?.textContent.replaceAll(',', '')
      const alt = document.querySelector('#alt')?.textContent
      if (speed && alt && parseFloat(speed) < 140 && (!alt.includes('km') || parseFloat(alt) < 2.5)) return
      advance()
    }
    throw Error('Descent timeout ' + document.body.innerText)
  })
}

export async function openFlightView(
  browser: Browser,
  reducedMotion: 'reduce' | 'no-preference',
  file = 'dist/Apogee.html',
) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    offline: true,
    reducedMotion,
  })
  const errors = collectErrors(page, 'page-and-console')
  const play = await installFlightDriver(page, { timing: 'milliseconds', first: true })
  await page.goto(pathToFileURL(file).href + '?mode=sandbox')
  await assemble(page)
  const shot = (name: string) => page.screenshot({ path: '/tmp/day-' + name + '.jpg', quality: 92 })
  return { page, errors, play, shot }
}

// The system clock keeps running before launch, so the sky and globes drift
// slowly. Moved views differ by a mean of 20 or more channel levels per pixel.
export async function sameView(p: Page, a: Buffer, b: Buffer) {
  const difference = await p.evaluate(
    async ([a, b]) => {
      const pixels = async (data: string) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const g = document.createElement('canvas').getContext('2d')
        if (!g) throw Error('Missing 2D context')
        g.canvas.width = image.width
        g.canvas.height = image.height
        g.drawImage(image, 0, 0)
        return g.getImageData(0, 0, image.width, image.height).data
      }
      const [x, y] = await Promise.all([pixels(a), pixels(b)])
      let total = 0
      for (let i = 0; i < x.length; i++) if (i % 4 !== 3) total += Math.abs(x[i] - y[i])
      return (total * 4) / 3 / x.length
    },
    [a.toString('base64'), b.toString('base64')],
  )
  return difference < 2
}

export async function prepareCameraView(p: Page) {
  const errors = collectErrors(p, 'page-and-console')
  await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await assemble(p)
  const click = (a: string) =>
    p
      .locator('[data-do="' + a + '"]:visible')
      .first()
      .click()
  return { errors, click }
}

export async function openLiveFlight(browser: Browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = collectErrors(p, 'page')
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
  return { p, errors, shot, click }
}
