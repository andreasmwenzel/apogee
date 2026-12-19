import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ConvexHttpClient } from 'convex/browser'
import type { Page, WebSocketRoute } from 'playwright'
import { record } from '../src/validation.ts'
import { list, select, rename, setTheme } from '../src/hosted/api.ts'
import { collectErrors, launchChrome } from './browser-helpers.ts'
import { origin, server, issued, renewed } from './hosted-fixture.ts'
import { issue, url } from './isolated-identity.ts'

const db = new ConvexHttpClient(url)
db.setAuth(issue(randomUUID()).token)
const browser = await launchChrome('canvas')
const resume = Promise.withResolvers<void>()

function selected(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(name), pressed: true }).waitFor()
}

async function pilotMenu(page: Page) {
  await page.getByRole('button', { name: /Pilot menu/ }).click()
}
async function leave(page: Page) {
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await pilotMenu(page)
  const leaveSystem = page.getByRole('button', { name: 'Leave system' })
  const left = await leaveSystem.boundingBox()
  const right = await page.getByRole('button', { name: 'Sign out' }).boundingBox()
  assert.ok(left && right && left.y === right.y && left.x + left.width <= right.x)
  assert.ok(left.height >= 44 && right.height >= 44)
  await leaveSystem.click()
  await page.getByRole('link', { name: 'Leave system' }).click()
}

async function create(page: Page, name: string, sandbox = false) {
  await page.getByRole('button', { name: 'New solar system' }).click()
  if (sandbox) await page.getByRole('radio', { name: 'Sandbox' }).check()
  await page.getByRole('radio', { name: sandbox ? 'green' : 'red', exact: true }).check()
  await page.getByLabel('Solar system name').fill(name)
  await page.getByRole('button', { name: 'Create solar system' }).click()
  await selected(page, name)
}

// Track DOM writes by region, including replacements of previously mounted nodes.
function observePicker(page: Page) {
  return page.evaluateHandle(() => {
    const regions = Array.from(
      document.querySelectorAll('.pilot, .system, .creation .intro, .creation .fields, [role=status]'),
    )
    const changed = new Set<string>()
    for (const region of regions) {
      const key = region.querySelector('.label')?.firstChild?.textContent?.trim() || region.tagName
      new MutationObserver(() => changed.add(key)).observe(region, {
        subtree: true,
        attributes: true,
        childList: true,
        characterData: true,
      })
    }
    return () => {
      if (regions.some((region) => !region.isConnected)) throw Error('Picker replaced an existing region')
      const result = [...changed].sort()
      changed.clear()
      return result
    }
  })
}

try {
  const desktop = await browser.newContext()
  const laptop = await desktop.newPage()
  const phone = await browser.newPage({ viewport: { width: 375, height: 730 } })
  const pages = [laptop, phone]
  const errors = pages.map((page) => collectErrors(page, 'page-and-console'))
  const sockets: WebSocketRoute[] = []
  await phone.routeWebSocket(url.replace(/^http/, 'ws') + '/**', async (socket) => {
    sockets.push(socket)
    if (sockets.length > 1) await resume.promise
    socket.connectToServer()
  })
  for (const page of pages) {
    page.setDefaultTimeout(8000)
    await page.goto(origin)
    assert.deepEqual(
      await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name)),
      [],
    )
    const signIn = page.getByRole('link', { name: 'Sign in' })
    assert.ok(
      await signIn.evaluate((button) => {
        const rect = button.getBoundingClientRect()
        return (
          Math.abs(rect.x + rect.width / 2 - innerWidth / 2) < 1 &&
          Math.abs(rect.y + rect.height / 2 - innerHeight / 2) < 1
        )
      }),
    )
    const assets = page.waitForResponse(origin + '/flight-assets.txt')
    await signIn.click()
    const manifest = await assets
    assert.ok(manifest.ok())
    assert.doesNotMatch(await manifest.text(), /\/assets\/sentry-/)
    await page.getByRole('button', { name: 'New solar system' }).waitFor()
    assert.equal(await page.getByRole('progressbar').count(), 0)
    assert.equal(new URL(page.url()).pathname, '/systems')
  }
  await create(laptop, 'Io')
  await selected(phone, 'Io')
  await create(laptop, 'Ares')
  await selected(phone, 'Ares')
  await create(phone, 'Selene', true)
  await selected(laptop, 'Selene')
  for (const page of pages) {
    assert.ok(
      await page.evaluate(() => {
        const root = document.documentElement
        return root.scrollHeight === innerHeight && root.scrollWidth === innerWidth
      }),
      'The system picker should fit the viewport',
    )
  }
  assert.ok(await phone.locator('.systems').evaluate((el) => el.scrollHeight > el.clientHeight))
  const changes = await observePicker(laptop)
  await laptop.getByRole('button', { name: /Ares/ }).click()
  await selected(laptop, 'Ares')
  assert.deepEqual(await changes.evaluate((read) => read()), ['Ares', 'Selene'])
  await selected(phone, 'Ares')
  const catalog = await db.query(list, {})
  assert.deepEqual(
    catalog?.systems.map((s) => [s.name, s.mode, s.selected]),
    [
      ['Selene', 'sandbox', false],
      ['Ares', 'career', true],
      ['Io', 'career', false],
    ],
  )
  assert.ok(catalog)
  // Wait for a scheduled renewal after sign-in, then ensure the subscription and draft survive.
  await laptop.getByRole('button', { name: 'New solar system' }).click()
  await laptop.getByRole('button', { name: 'Zoom in' }).waitFor()
  const creation = await observePicker(laptop)
  const draft = laptop.getByLabel('Solar system name')
  await draft.fill('In progress')
  assert.deepEqual(await creation.evaluate((read) => read()), [])
  const refresh = await laptop.waitForResponse(origin + '/token')
  assert.equal(refresh.status(), 200)
  assert.ok(renewed > 0)
  assert.deepEqual(await creation.evaluate((read) => read()), [])
  await db.mutation(rename, { displayName: 'Nova' })
  for (const page of pages) await page.getByRole('button', { name: /Pilot menu · Nova/ }).waitFor()
  assert.deepEqual(await creation.evaluate((read) => read()), ['BUTTON'])
  console.log('Both browsers and an independent Convex client agree on pilot, creation and selection.')

  assert.equal(sockets.length, 1)
  await sockets[0].close({ code: 1000 })
  await phone.getByText('Reconnecting…').waitFor()
  assert.ok(await phone.getByRole('button', { name: /Selene/ }).isDisabled())
  await db.mutation(select, { id: catalog.systems[0].id })
  await selected(phone, 'Ares')
  assert.deepEqual(await creation.evaluate((read) => read()), [])
  assert.equal(await draft.inputValue(), 'In progress')
  assert.ok(await draft.evaluate((field) => field === document.activeElement))
  await laptop.getByRole('button', { name: 'Solar systems', exact: true }).click()
  await selected(laptop, 'Selene')
  assert.equal(await laptop.getByRole('button', { pressed: true }).count(), 1)
  console.log('Remote selection and renewal preserved the draft and focus.')
  resume.resolve()
  await selected(phone, 'Selene')
  await phone.getByText('Live', { exact: true }).waitFor()
  assert.ok(sockets.length >= 2)
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Disconnected browser caught up with a missed selection over a new Convex WebSocket.')

  const tab = await laptop.context().newPage()
  await tab.goto(origin + '/systems')
  await selected(tab, 'Selene')
  const old = new ConvexHttpClient(url)
  old.setAuth(issue(issued[0].sessionId).token)
  assert.ok(await old.query(list, {}))
  await pilotMenu(laptop)
  await laptop.getByRole('button', { name: 'Sign out' }).click()
  await laptop.getByRole('link', { name: 'Sign in' }).waitFor()
  await tab.getByText('Session ended').waitFor({ timeout: 6000 })
  assert.doesNotMatch(await tab.locator('body').innerText(), /Nova|Ares|Selene/)
  assert.equal(await old.query(list, {}), null)
  assert.equal(await old.mutation(select, { id: catalog.systems[1].id }), false)
  await create(phone, 'Terra')
  await laptop.getByRole('link', { name: 'Sign in' }).click()
  await selected(laptop, 'Terra')
  await laptop.reload()
  await selected(laptop, 'Terra')
  console.log('Logout cleared a sibling tab and revoked its old token. Another device stayed live.')
  await pilotMenu(laptop)
  await laptop.getByRole('button', { name: 'Account & preferences' }).click()
  assert.equal(new URL(laptop.url()).pathname, '/systems')
  const name = laptop.getByLabel('Display name')
  assert.equal(await name.inputValue(), 'Nova')
  await name.fill('Vega')
  await laptop.getByRole('button', { name: 'Save' }).click()
  await laptop.getByText('Display name saved.').waitFor()
  await phone.getByRole('button', { name: /Pilot menu · Vega/ }).waitFor()
  await laptop.getByRole('button', { name: 'Mint' }).click()
  await phone.locator('.hosted[data-theme=mint]').waitFor()
  await laptop.getByRole('button', { name: 'Close preferences' }).click()
  await phone.getByRole('button', { name: 'New solar system' }).click()
  const turntable = phone.getByRole('button', { name: /Rotate rocket/ })
  const zoom = phone.getByRole('button', { name: 'Zoom in' })
  await zoom.waitFor()
  const target = await zoom.boundingBox()
  assert.ok(target && target.width >= 44 && target.height >= 44)
  await phone.getByLabel('Solar system name').fill('Untitled')
  assert.ok(await phone.getByRole('button', { name: 'Create solar system' }).isDisabled())
  await phone.getByRole('radio', { name: 'red', exact: true }).check()
  // Read the Canvas fallback directly so keyboard focus rings and scrolling don't affect the pixels.
  const rocket = () => phone.evaluate(() => document.querySelector('canvas')?.toDataURL())
  const red = await rocket()
  await pilotMenu(phone)
  await phone.getByRole('button', { name: 'Account & preferences' }).click()
  await phone.getByRole('button', { name: 'Close preferences' }).click()
  assert.equal(await phone.getByLabel('Solar system name').inputValue(), 'Untitled')
  await db.mutation(setTheme, { theme: 'violet' })
  await phone.locator('.hosted[data-theme=violet]').waitFor()
  assert.ok((await rocket()) === red)
  await turntable.press('ArrowUp')
  assert.ok((await rocket()) !== red)
  await turntable.press('Home')
  assert.ok((await rocket()) === red)
  // At high zoom the rocket should continue behind the controls past the drag area.
  for (let i = 0; i < 5; i++) await zoom.click()
  assert.ok(await zoom.isDisabled())
  assert.ok(
    await turntable.evaluate((button) => {
      const canvas = document.querySelector('canvas')
      const context = canvas?.getContext('2d')
      if (!canvas || !context) return false
      const page = canvas.getBoundingClientRect()
      const drag = button.getBoundingClientRect()
      const y = Math.ceil(((drag.bottom - page.top + 2) * canvas.height) / page.height)
      const row = context.getImageData(0, y, canvas.width, 1)
      return row.data.some((value, i) => i % 4 === 3 && value > 0)
    }),
  )
  await turntable.press('Home')
  await turntable.press('ArrowRight')
  assert.ok((await rocket()) !== red)
  await phone.getByRole('button', { name: 'Solar systems', exact: true }).click()
  const initial = (await db.query(list, {}))?.systems
  assert.ok(initial)
  const [terra, selene] = initial
  const showSettings = async (page: Page, title: string) => {
    // Hosted pilots reach Settings through the pilot menu.
    await page.getByRole('button', { name: /Pilot menu/ }).click({ timeout: 15000 })
    await page.locator('[data-do="settings"]:visible').click()
    await page.locator('dialog').getByText(title, { exact: true }).waitFor()
  }
  await laptop.evaluate(() => localStorage.setItem('apogee-v1', JSON.stringify({ name: 'Local rocket' })))
  await laptop.getByRole('link', { name: 'Play Terra' }).click()
  await showSettings(laptop, 'Terra')
  const transfers = await laptop.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter(
        (r): r is PerformanceResourceTiming =>
          r instanceof PerformanceResourceTiming && /\/assets\/index-.*\.(js|css)$/.test(r.name),
      )
      .map((r) => r.transferSize),
  )
  assert.deepEqual(transfers, [0, 0], 'Play should reuse the game bundle and styles downloaded at sign-in')
  assert.equal(await laptop.locator('body').getAttribute('data-view'), 'build')
  assert.equal(await laptop.locator('.paints .on').getAttribute('aria-label'), 'Red')
  assert.equal(await laptop.locator('html').getAttribute('data-theme'), 'violet')
  const launch = laptop.locator('.buildBottom [data-do=pad]')
  const launchColor = () =>
    launch.evaluate(async (button) => {
      await Promise.all(button.getAnimations().map((a) => a.finished))
      return getComputedStyle(button).backgroundColor
    })
  assert.ok(await launch.isEnabled())
  const violet = await launchColor()
  const modes = 'dialog :is([data-do=manual], [data-do=coach], [data-do=assist])'
  assert.equal(await laptop.locator(modes).count(), 0)
  const change = await laptop.waitForResponse((r) => r.url().includes('/system/save?'))
  assert.ok(change.ok())
  assert.ok(!new URL(change.url()).searchParams.has('scale'))
  await leave(laptop)
  await selected(laptop, 'Terra')
  await laptop.getByRole('button', { name: /Selene/ }).click()
  await laptop.getByRole('link', { name: 'Play Selene' }).click()
  await showSettings(laptop, 'Selene')
  assert.equal(await laptop.locator(modes).count(), 0)
  assert.equal(await laptop.locator('.paints .on').getAttribute('aria-label'), 'Green')
  assert.equal(await laptop.locator('.paints button:disabled').count(), 0)
  assert.equal(await laptop.getByRole('button', { name: /^(Static|Rotating|Scale |Full size)/ }).count(), 0)
  const changed = (await db.query(list, {}))?.systems
  assert.ok(changed && changed[0].systemTime > terra.systemTime)
  assert.equal(changed[1].systemTime, selene.systemTime)
  await leave(laptop)
  await laptop.getByRole('button', { name: /Terra/ }).click()
  await selected(phone, 'Terra')
  const opened = phone.waitForResponse((r) => r.url().includes('/system/open?'))
  await phone.getByRole('link', { name: 'Play Terra' }).click()
  await showSettings(phone, 'Terra')
  assert.equal(await phone.locator(modes).count(), 0)
  const data: unknown = await (await opened).json()
  assert.ok(record(data) && record(data.system))
  assert.equal(data.system.systemTime, changed[0].systemTime)
  assert.equal(data.system.theme, 'violet')
  assert.equal(changed[0].primaryColor, 'red')
  assert.equal(changed[1].primaryColor, 'green')
  assert.equal(
    await laptop.evaluate(() => localStorage.getItem('apogee-v1')),
    JSON.stringify({ name: 'Local rocket' }),
  )
  console.log('Switching systems kept their clocks and local progress separate across devices.')
  // Cancel leaves the phone in control. Only the confirmed handoff can displace it.
  const playTerra = laptop.getByRole('link', { name: 'Play Terra' })
  const prompt = laptop.getByRole('dialog', { name: 'Transfer control to this device?' })
  await playTerra.click()
  await prompt.getByRole('button', { name: 'Cancel' }).click()
  await selected(laptop, 'Terra')
  assert.ok((await phone.waitForResponse((r) => r.url().includes('/system/save?'))).ok())
  await playTerra.click()
  await prompt.waitFor()
  await laptop.keyboard.press('Escape')
  await selected(laptop, 'Terra')
  await playTerra.click()
  await prompt.waitFor()
  // A successful heartbeat can race the confirmation. Observe the next one
  // without starting the deadline while the transfer dialog is still loading.
  await Promise.all([
    phone.waitForResponse((r) => r.url().includes('/system/save?') && r.status() === 409, { timeout: 15000 }),
    prompt.getByRole('button', { name: 'Transfer control' }).click(),
  ])
  await showSettings(laptop, 'Terra')
  await selected(phone, 'Terra')
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  await pilotMenu(laptop)
  await laptop.keyboard.press('Escape')
  await laptop.locator('#pilot-menu').waitFor({ state: 'hidden' })
  assert.equal(await laptop.locator('body').getAttribute('data-view'), 'build')
  const game = laptop.url()
  await pilotMenu(laptop)
  await laptop.getByRole('button', { name: 'Account & preferences' }).click()
  assert.equal(await name.inputValue(), 'Vega')
  await name.fill('Altair')
  await laptop.getByRole('button', { name: 'Save', exact: true }).click()
  await phone.getByRole('button', { name: /Pilot menu · Altair/ }).waitFor()
  await laptop.getByRole('button', { name: 'Cobalt' }).click()
  await phone.locator('.hosted[data-theme=cobalt]').waitFor()
  await laptop.locator('html[data-theme=cobalt]').waitFor()
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(laptop.url(), game)
  assert.equal(await laptop.locator('.paints .on').getAttribute('aria-label'), 'Red')
  const cobalt = await launchColor()
  assert.notEqual(cobalt, violet)
  await laptop.locator('header [data-do=program]').click()
  const accent = await laptop.locator('.pilot b').evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(cobalt, accent)
  for (const selector of ['.labTrack [aria-pressed=true]', '.labNext small:first-child']) {
    assert.equal(await laptop.locator(selector).evaluate((el) => getComputedStyle(el).color), accent)
  }
  assert.equal(
    await laptop
      .locator('dialog .primary[data-do=close]')
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    accent,
  )
  assert.equal(
    await laptop.locator('.labNext .primary:disabled').evaluate((el) => getComputedStyle(el).backgroundColor),
    await laptop
      .locator('.labTrack [aria-pressed=true]')
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  )
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  await laptop.getByRole('button', { name: /Pilot menu · Altair/ }).waitFor()
  await pilotMenu(laptop)
  const lastSave = laptop.waitForResponse(
    (r) => r.url().includes('/system/save?') && r.url().includes('away=true'),
  )
  await laptop.getByRole('button', { name: 'Sign out' }).click()
  assert.ok((await lastSave).ok())
  await laptop.getByRole('link', { name: 'Sign in' }).waitFor()
  await selected(phone, 'Terra')
  assert.deepEqual(errors, [
    [],
    ['Failed to load resource: the server responded with a status of 409 (Conflict)'],
  ])
  console.log('Account edits and solar systems share live pilot data.')
} finally {
  resume.resolve()
  await browser.close()
  server.close()
}
