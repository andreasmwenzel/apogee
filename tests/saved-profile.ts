import assert from 'node:assert/strict'
import type { Page } from 'playwright'
import { required } from '../src/required.ts'
import { loadProfile } from '../src/app/profile.ts'

// Use the game's own decoder, but fail if a test was looking at a missing
// save or if restoration had to repair the stored configuration.
export async function profile(page: Page) {
  const raw = required(await page.evaluate(() => localStorage.getItem('apogee-v1')), 'Missing saved profile')
  const { state } = loadProfile({ getItem: () => raw })
  const stored: unknown = JSON.parse(raw)
  assert.ok(stored && typeof stored === 'object' && 'config' in stored)
  const restored: unknown = JSON.parse(JSON.stringify(state.config))
  assert.deepEqual(stored.config, restored)
  return state
}

export async function savedStack(page: Page) {
  const { config } = await profile(page)
  return { ...config, nodes: required(config.nodes, 'Expected an assembled stack') }
}
