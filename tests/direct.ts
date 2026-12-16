import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'
import type { Page, WebSocketRoute } from 'playwright'
import { list, select } from '../src/systems/api.ts'
import { collectErrors, launchChrome } from './browser-helpers.ts'
import { origin, server } from './direct-fixture.ts'
import { issue, url } from './isolated-identity.ts'

const db = new ConvexHttpClient(url)
db.setAuth(issue(randomUUID()).token)
const rename = makeFunctionReference<'mutation', { displayName: string }>('players:rename')
const browser = await launchChrome('canvas')
const resume = Promise.withResolvers<void>()

function selected(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(name), pressed: true }).waitFor()
}

async function create(page: Page, name: string) {
  await page.getByLabel('Solar system name').fill(name)
  await page.getByRole('button', { name: 'Create solar system' }).click()
  await selected(page, name)
}

// Track DOM writes by region, including replacements of previously mounted nodes.
function observePicker(page: Page) {
  return page.evaluateHandle(() => {
    const regions = Array.from(document.querySelectorAll('h2, .system, .detail, [role=status]'))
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
  const laptop = await browser.newPage()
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
    await page.getByRole('button', { name: 'Pilot' }).click()
    await page.getByLabel('Solar system name').waitFor()
  }
  await create(laptop, 'Io')
  await selected(phone, 'Io')
  await create(laptop, 'Ares')
  await selected(phone, 'Ares')
  await phone.getByLabel('Sandbox').check()
  await create(phone, 'Selene')
  await selected(laptop, 'Selene')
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
  const draft = laptop.getByLabel('Solar system name')
  await draft.fill('In progress')
  assert.deepEqual(await changes.evaluate((read) => read()), ['SECTION'])
  const renewed = await laptop.waitForResponse(origin + '/owner')
  assert.equal(renewed.status(), 200)
  assert.deepEqual(await changes.evaluate((read) => read()), [])
  await db.mutation(rename, { displayName: 'Jo' })
  for (const page of pages) await page.getByRole('heading', { name: 'Jo' }).waitFor()
  assert.deepEqual(await changes.evaluate((read) => read()), ['H2'])
  console.log('Both browsers and an independent Convex client agree on pilot, creation and selection.')

  assert.equal(sockets.length, 1)
  await sockets[0].close({ code: 1000 })
  await phone.getByText('Reconnecting…').waitFor()
  assert.ok(await phone.getByRole('button', { name: /Selene/ }).isDisabled())
  await db.mutation(select, { id: catalog.systems[0].id })
  await selected(laptop, 'Selene')
  await selected(phone, 'Ares')
  assert.deepEqual(await changes.evaluate((read) => read()), ['Ares', 'Selene'])
  assert.equal(await laptop.getByRole('button', { pressed: true }).count(), 1)
  assert.equal(await draft.inputValue(), 'In progress')
  assert.ok(await draft.evaluate((field) => field === document.activeElement))
  console.log('Only the pilot heading and the two affected selection rows changed. Draft retained focus.')
  resume.resolve()
  await selected(phone, 'Selene')
  await phone.getByText('Live', { exact: true }).waitFor()
  assert.ok(sockets.length >= 2)
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Disconnected browser caught up with a missed selection over a new Convex WebSocket.')

  await laptop.getByRole('button', { name: 'Sign out' }).click()
  // Catch even a transient render of the cached pilot list during reauthentication.
  await laptop.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Your solar systems"]')) document.body.dataset.leaked = 'true'
    }).observe(document.body, { childList: true, subtree: true })
  })
  await laptop.getByRole('button', { name: 'Visitor' }).click()
  await laptop.getByText('This account has no access.').waitFor()
  await create(phone, 'Terra')
  assert.equal(await laptop.locator('body').getAttribute('data-leaked'), null)
  assert.doesNotMatch(await laptop.locator('body').innerText(), /Jo|Ares|Selene|Terra/)
  await laptop.getByRole('button', { name: 'Sign out' }).click()
  await laptop.getByRole('button', { name: 'Pilot' }).click()
  await selected(laptop, 'Terra')
  assert.deepEqual(errors.flat(), [])
  console.log('Visitor denied, pilot resubscribed and caught up in the same tab.')
} finally {
  resume.resolve()
  await browser.close()
  server.close()
}
