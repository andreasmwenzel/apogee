// Run against the standalone build in a disposable profile. Time only
// animation frame intervals, excluding camera switches and screenshots.
import assert from 'node:assert/strict'
import { launchChrome, collectErrors } from '../../browser-helpers.ts'
import { isUpdate } from '../../../src/cooperative/protocol.ts'
import { percentile } from '../launch/network.ts'

const port = Number(process.argv[2] ?? 4799)
const renderer = process.argv.includes('--gl') ? 'webgl' : 'canvas'
const descent = process.argv.includes('--descent')
const route = descent
  ? '/descent'
  : process.argv.includes('--entry')
    ? '/entry'
    : process.argv.includes('--impacts')
      ? '/fly'
      : '/stress'
const browser = await launchChrome(renderer)
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = collectErrors(page, 'page')
  const attached = new Map<number, boolean>()
  let ack = 0
  page.on('websocket', (s) =>
    s.on('framereceived', ({ payload }) => {
      const data: unknown = JSON.parse(payload.toString())
      if (!isUpdate(data)) return
      ack = data.ack
      for (const part of data.debris?.put ?? []) attached.set(part.id, !!part.mount)
    }),
  )
  await page.goto('http://127.0.0.1:' + port + route)
  const button = (id: string) => page.locator('[data-do="' + id + '"]:visible').first()
  await page.locator('[data-do=camera-own][aria-pressed=true]').waitFor()
  const frames = async () => {
    const values = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const times: number[] = []
          function loop(now: number) {
            times.push(now)
            if (now - times[0] >= 3000) resolve(times.slice(1).map((t, i) => t - times[i]))
            else requestAnimationFrame(loop)
          }
          requestAnimationFrame(loop)
        }),
    )
    return { median: percentile(values, 0.5), p95: percentile(values, 0.95) }
  }
  await page.waitForTimeout(3000)
  assert.equal(attached.size, route === '/entry' ? 0 : route === '/fly' ? 192 : 384)
  assert.equal([...attached.values()].filter(Boolean).length, descent || route === '/stress' ? 384 : 0)
  await button('camera-crew-8').click()
  await page.locator('[data-do=camera-crew-8][aria-pressed=true]').waitFor()
  if (!descent) await button('camera-own').click()
  const before = await frames()
  await button('triggerScenario').click()
  const firstThreeSeconds = await frames()
  if (route === '/fly')
    await page
      .getByText(/All three impacts/)
      .first()
      .waitFor({ timeout: 15000 })
  assert.equal(ack, 1)
  if (descent) {
    assert.ok(attached.size >= 384)
    await button('camera-own').click()
  } else assert.equal(attached.size, route === '/entry' ? 16 : route === '/fly' ? 195 : 384)
  assert.ok([...attached.values()].every((v) => !v))
  assert.ok(await button('triggerScenario').isDisabled())
  await page.keyboard.press('m')
  await button('debris').click()
  await page.locator('[data-do=debris][aria-pressed=true]').waitFor()
  await page.keyboard.press('m')
  await page.locator('[data-do=camera-own][aria-pressed=true]').waitFor()
  assert.deepEqual(errors, [])
  console.log({ route, renderer, before, firstThreeSeconds })
} finally {
  await browser.close()
}
