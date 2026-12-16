import assert from 'node:assert/strict'
import { accountFixture } from './account-fixture.ts'
import { collectErrors, launchChrome } from './browser-helpers.ts'

const { server, origin } = await accountFixture()
const browser = await launchChrome('canvas')
try {
  const page = await browser.newPage()
  const errors = collectErrors(page, 'page-and-console')
  await page.goto(origin)
  await page.getByRole('link', { name: 'Sign in' }).click()
  await page.getByLabel('Display name').fill('Nova')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByText('Display name saved.').waitFor()
  await page.getByRole('link', { name: 'Play Apogee' }).click()
  await page.locator('[data-do="settings"]:visible').click({ timeout: 12000 })
  await page.getByText('Pilot account and sign out').click()
  assert.equal(await page.getByLabel('Display name').inputValue(), 'Nova')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('link', { name: 'Sign in' }).waitFor()
  assert.equal((await page.request.get(origin + '/account')).status(), 401)
  assert.deepEqual(errors, [])
  console.log('Hosted sign-in, display name, game entry, account settings and sign-out passed')
} finally {
  await browser.close()
  server.close()
}

// Model a second admitted account here while the real deployment remains owner-only.
let pilot = 'Kit'
let subscriptions = 0
const switched = await accountFixture(
  {
    watch(token, update) {
      subscriptions++
      void token(false).then((name) => {
        if (!name) throw new Error('Expected a signed-in pilot')
        update({
          pilot: name,
          systems: [{ id: '1', name: name + ' system', systemTime: 0, mode: 'career', selected: true }],
        })
      })
      return () => {
        subscriptions--
      }
    },
    change: async () => {
      throw new Error('Stale write reached storage')
    },
  },
  {
    finish: async () => ({
      subject: pilot,
      token: pilot,
      sessionId: pilot,
      expires: Date.now() + 600000,
      refreshToken: 'test',
    }),
    signIn: async ({ subject }) => ({ id: subject, displayName: subject, role: 'player' }),
  },
)
const profiles = await launchChrome('canvas')
try {
  const context = await profiles.newContext()
  const page = await context.newPage()
  const tab = await context.newPage()
  const errors = collectErrors(page, 'page-and-console')
  await page.goto(switched.origin + '/login')
  await page.goto(switched.origin + '/systems')
  await page.getByRole('heading', { name: 'Kit system' }).waitFor()
  await tab.goto(switched.origin + '/systems')
  await tab.getByRole('heading', { name: 'Kit system' }).waitFor()
  assert.equal(subscriptions, 1)
  const request = page.waitForRequest((req) => req.method() === 'POST')
  await page.route('**/systems', (route) => route.fulfill({ status: 204 }), { times: 1 })
  await page.getByRole('button', { name: 'New solar system' }).click()
  await page.getByLabel('Solar system name').fill('Private draft')
  await page.getByRole('button', { name: 'Create solar system' }).click()
  const oldForm = (await request).postData()
  assert.ok(oldForm)
  pilot = 'Jo'
  await tab.goto(switched.origin + '/login')
  await page.getByText('Session ended').waitFor({ timeout: 5000 })
  assert.equal(await page.getByText('Kit system').count(), 0)
  assert.equal(subscriptions, 0)
  await page.goto(switched.origin + '/systems')
  await page.getByRole('heading', { name: 'Jo system' }).waitFor()
  assert.equal(await page.getByText('Kit system').count(), 0)
  const stale = await page.request.post(switched.origin + '/systems', {
    headers: { origin: switched.origin },
    data: oldForm,
  })
  assert.equal(stale.status(), 403)
  assert.deepEqual(errors, [])
  console.log('Shared subscription, account switch and stale form rejection passed')
} finally {
  await profiles.close()
  switched.server.close()
}
