import { launchChrome } from './browser-helpers.ts'
import { openFlightView } from './vehicle.ts'
import { readFileSync } from 'node:fs'
import type { Segment } from '../src/flight/history.ts'
import { replay } from '../src/flight/replay.ts'
import assert from 'node:assert/strict'
const browser = await launchChrome('canvas')
try {
  const { page, play, errors } = await openFlightView(browser, 'reduce')
  page.setDefaultTimeout(6000)
  await play(0, 'stage', 200, 200)
  await page.keyboard.press('F3')
  await play(100)
  const click = (query: string) =>
    page.locator(query).evaluate((b) => {
      if (b instanceof HTMLElement) b.click()
    })
  await click('.debugPanel summary')
  await page.getByText('Enable debug physics', { exact: true }).evaluate((b) => {
    if (b instanceof HTMLElement) b.click()
  })
  await play(200)
  await page.getByText('Reset impact defaults', { exact: true }).evaluate((b) => {
    if (b instanceof HTMLElement) b.click()
  })
  await play(200)

  const downloaded = page.waitForEvent('download')
  await page.getByText('Download recent local replays', { exact: true }).evaluate((b) => {
    if (b instanceof HTMLElement) b.click()
  })
  const log: unknown = JSON.parse(readFileSync(await (await downloaded).path(), 'utf8'))

  assert.ok(Array.isArray(log) && log.length >= 3)
  function check(s: Segment) {
    assert.equal(s.mode, 'debug')
    const out = replay(s).checkpoint
    assert.ok(out.flight && s.end.flight)
    for (const k of ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz'] as const)
      assert.equal(out.flight[k], s.end.flight[k])
  }
  log.forEach(check)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
