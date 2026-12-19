// Break the built hosted game on purpose and inspect what would reach Sentry.
// --live sends the same synthetic failures to the real projects named in the environment.
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { json } from 'node:stream/consumers'
import { setTimeout as delay } from 'node:timers/promises'
import { serverReports } from '../server/reports.ts'
import { required } from '../src/required.ts'
import { record } from '../src/validation.ts'
import { accountFixture } from './account-fixture.ts'
import { launchChrome, localServerURL } from './browser-helpers.ts'
import { reportSink, summarize, type SinkMode } from './report-sink.ts'

const live = process.argv.includes('--live')
const system = {
  id: 'system-private',
  playerId: 'test-pilot',
  revision: 0,
  name: 'Private system',
  mode: 'sandbox',
  systemTime: 1800000000,
  pilot: 'Test pilot',
  primaryColor: 'green',
  theme: 'cobalt',
}

async function until(check: () => boolean, message: string) {
  for (let i = 0; i < 100; i++) {
    if (check()) return
    await delay(100)
  }
  assert.fail(message)
}

async function play(mode: SinkMode | 'disabled') {
  const sink = await reportSink(mode === 'disabled' ? 'accept' : mode)
  const reports = mode === 'disabled' ? undefined : serverReports(live ? process.env : sink.env)
  if (live) required(reports, 'Set the Sentry DSNs, APOGEE_RELEASE and APOGEE_ENVIRONMENT')
  const saves: number[] = []
  let failing = false
  let failures = 0
  // Answer only the two mutations that play needs.
  const convex = createServer((req, res) => {
    void (async () => {
      const body: unknown = req.method === 'POST' ? await json(req) : null
      const path = record(body) ? body.path : undefined
      const reply = (status: number, value: object) =>
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))
      if (path === 'systems:checkpoint' && failing) {
        failures++
        return reply(560, { status: 'error', errorMessage: '[Request ID: 0123abcd] Server Error private' })
      }
      if (path === 'systems:checkpoint') saves.push(failures)
      reply(200, { status: 'success', value: path === 'systems:open' ? system : true })
    })()
  }).listen(0, '127.0.0.1')
  await once(convex, 'listening')
  const { server, origin } = await accountFixture(localServerURL(convex), undefined, reports)
  const browser = await launchChrome('webgl')
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const loaded: string[] = []
    page.on('request', (request) => loaded.push(request.url()))
    // Sign in without opening the account page, which needs a live Convex connection.
    await page.request.get(origin + '/login')
    await page.goto(origin + '/play?system=' + system.id)
    // Hosted pilots reach Settings through the pilot menu.
    const menu = page.getByRole('button', { name: /Pilot menu/ })
    const openSettings = async () => {
      await menu.click()
      await page.locator('[data-do="settings"]:visible').click()
    }
    await menu.waitFor({ timeout: 20000 })
    await page.locator('#startup').waitFor({ state: 'detached' })
    const sync = () =>
      page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    const leave = () =>
      page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
    await until(() => saves.length > 0, 'The first save did not arrive')
    assert.ok(!loaded.some((url) => url.includes('/assets/sentry')), 'Loaded Sentry before any failure')

    // A reconnect loop. Every check-in fails until the database returns.
    failing = true
    for (let i = 0; i < 15; i++) {
      await leave()
      await sync()
    }
    await until(() => failures >= 15, 'Expected repeated failed saves')
    failing = false
    await leave()
    await sync()
    await until(() => saves.at(-1) === failures, 'Saving did not recover')

    // Make the game's own event listeners throw over and over.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get() {
          throw new TypeError('private save contents')
        },
      })
      for (let i = 0; i < 50; i++) document.dispatchEvent(new Event('visibilitychange'))
      Reflect.deleteProperty(document, 'hidden')
    })
    // Lose the graphics context the way a driver reset does.
    await page.evaluate(() => {
      for (const canvas of document.querySelectorAll('canvas')) {
        canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      }
    })
    if (mode === 'accept' && !live) {
      // A truncated reply while opening a system.
      const other = await browser.newPage()
      await other.request.get(origin + '/login')
      await other.route('**/system/open?*', (route) => route.fulfill({ status: 200, body: '{"system":' }))
      await other.goto(origin + '/play?system=' + system.id)
      await other.waitForURL(origin + '/systems')
      await other.close()
    }
    if (live) {
      await delay(5000)
      await reports?.flush()
    } else if (mode === 'accept') {
      await until(() => sink.received.length >= 4, 'Missing reports')
      await delay(500)
      assert.deepEqual(
        sink.received
          .map(summarize)
          .map(({ project, operation, type }) => [project, operation, type].join(' '))
          .sort(),
        [
          'browser play.open Error',
          'browser webgl.context WebGLContextLost',
          'browser window.error TypeError',
          'convex systems:checkpoint Error',
        ],
      )
      const uncaught = required(
        sink.received.find(({ event }) => summarize({ project: '', event }).type === 'TypeError'),
      )
      assert.ok(summarize(uncaught).files.some((file) => /^\/assets\/index-.*\.js$/.test(file)))
      for (const { raw, headers } of sink.received) {
        assert.doesNotMatch(raw, /private|secret|owner|session|localhost|127\.0\.0\.1:\d+\/play|user_/i)
        assert.ok(raw.includes('"user":{"geo":{}}'))
        assert.ok(raw.includes('"infer_ip":"never"') && !raw.includes('"infer_ip":"auto"'))
        assert.doesNotMatch(headers, /cookie|referer|private|secret/i)
      }
      console.log(JSON.stringify(uncaught.event, null, 2))
    } else if (mode === 'disabled') {
      await delay(500)
      assert.equal(sink.received.length, 0)
      const outside = loaded.filter((url) => url.startsWith('http') && !url.startsWith(origin))
      assert.deepEqual(outside, [])
    } else {
      await until(() => sink.received.length > 0, 'No delivery was attempted')
    }

    // The pilot can still save to both the server and this browser.
    const before = saves.length
    await leave()
    await sync()
    await until(() => saves.length > before, 'Saving stopped after the failures')
    await openSettings()
    await page.locator('dialog [data-do="sound"]').click()
    await page.reload()
    await menu.waitFor({ timeout: 20000 })
    await openSettings()
    assert.equal(await page.locator('dialog [data-do="sound"]').innerText(), 'Sound off')
    console.log('Hosted play kept saving with reporting in this state: ' + (live ? 'live' : mode))
  } finally {
    await browser.close()
    for (const listener of [server, convex]) {
      listener.closeAllConnections()
      listener.close()
    }
    sink.close()
  }
}

for (const mode of live
  ? (['accept'] as const)
  : (['accept', 'disabled', 'quota', 'hang', 'refuse'] as const))
  await play(mode)
