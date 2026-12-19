import type { Page } from 'playwright'
import { readFileSync } from 'node:fs'
import type { Segment } from '../src/flight/history.ts'
import { replay } from '../src/flight/replay.ts'
import assert from 'node:assert/strict'
// Run in the signed-in developer Sandbox, after a launch.
export async function verifyReplays(page: Page) {
  const downloaded = page.waitForEvent('download')
  await page.getByText('Download recent local replays', { exact: true }).evaluate((b) => {
    if (b instanceof HTMLElement) b.click()
  })
  const log: unknown = JSON.parse(readFileSync(await (await downloaded).path(), 'utf8'))

  assert.ok(Array.isArray(log) && log.length >= 1)
  function check(s: Segment) {
    assert.equal(s.mode, 'debug')
    const out = replay(s).checkpoint
    assert.ok(out.flight && s.end.flight)
    for (const k of ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz'] as const)
      assert.equal(out.flight[k], s.end.flight[k])
  }
  log.forEach(check)
}
