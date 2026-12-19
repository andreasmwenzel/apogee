import { launchChrome } from './browser-helpers.ts'
import assert from 'node:assert/strict'
import { design, starter } from '../src/vehicle/parts.ts'

// Serve the production files through Playwright so the entry and images can
// be held independently, without a server or a real network connection.
const browser = await launchChrome('canvas')
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const url = 'https://apogee.test/index.html?mode=sandbox&room='
  const game = Promise.withResolvers<void>()
  let scenery = Promise.withResolvers<void>()
  let broken: string | null = null
  await page.route('https://apogee.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (broken && path.endsWith(broken)) return route.abort()
    if (path.endsWith('.js') || path.endsWith('.css')) await game.promise
    if (path.endsWith('.png')) await scenery.promise
    await route.fulfill({ path: 'dist' + path })
  })
  await page.addInitScript((config) => {
    localStorage.setItem('apogee-v1', JSON.stringify({ config }))
  }, design(starter))
  await page.clock.install()
  await page.goto(url, { waitUntil: 'commit' })
  const splash = page.locator('#startup')
  await splash.waitFor()
  assert.equal(await page.locator('#startup-step').textContent(), 'Loading flight systems')
  const note = await page.locator('#crew-note').textContent()
  assert.ok(note)
  await page.clock.fastForward(4300)
  assert.notEqual(await page.locator('#crew-note').textContent(), note)
  assert.equal(await splash.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  game.resolve()
  await page.getByText('Loading Terra scenery').waitFor()
  scenery.resolve()
  await splash.waitFor({ state: 'detached' })
  assert.ok(await page.locator('[data-do=stage]').isVisible())
  await page.locator('[data-do=build]:visible').first().click()
  assert.equal(await splash.count(), 0)
  await page.locator('.buildBottom [data-do=pad]').click()
  // The hangar can open without textures. A saved pad can also continue
  // if its sky never arrives.
  scenery = Promise.withResolvers<void>()
  await page.goto(url, { waitUntil: 'commit' })
  await page.getByText('Loading Terra scenery').waitFor()
  await page.clock.fastForward(8100)
  await splash.waitFor({ state: 'detached' })
  scenery.resolve()
  for (const file of ['.js', '.css']) {
    broken = file
    await page.reload()
    await page.getByText('Apogee couldn’t start').waitFor()
    broken = null
    await page.getByRole('link', { name: 'Reload Apogee' }).click()
    await splash.waitFor({ state: 'detached' })
  }
  console.log('Early splash, rotating crew notes, reduced motion, scenery, first frame and retry passed')
} finally {
  await browser.close()
}
