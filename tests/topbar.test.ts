import assert from 'node:assert/strict'
import { test } from 'node:test'
import { topBar, type TopBarContext } from '../src/ui/topbar.ts'

const base: TopBarContext = { view: 'pad', flying: false, shared: false, signedIn: true, tracked: 0 }

void test('a new pilot on the pad sees the other views and mission control', () => {
  assert.deepEqual(topBar(base), { views: ['build', 'map'], tools: ['program'], menu: 'pilot' })
})

void test('flight hides assembly but keeps the map, fleet and mission control', () => {
  assert.deepEqual(topBar({ ...base, flying: true }), {
    views: ['map'],
    tools: ['tracking', 'program'],
    menu: 'pilot',
  })
  assert.deepEqual(topBar({ ...base, view: 'map', flying: true }).views, ['pad'])
})

void test('each view offers the other two', () => {
  assert.deepEqual(topBar({ ...base, view: 'build' }).views, ['pad', 'map'])
  assert.deepEqual(topBar({ ...base, view: 'map' }).views, ['pad', 'build'])
})

void test('the fleet appears once a flight is recorded', () => {
  assert.deepEqual(topBar({ ...base, tracked: 1 }).tools, ['tracking', 'program'])
})

void test('a shared room hides the local fleet and program', () => {
  assert.deepEqual(topBar({ ...base, shared: true, flying: true, tracked: 3 }).tools, [])
})

void test('a local game puts settings where the pilot menu would be', () => {
  assert.equal(topBar({ ...base, signedIn: false }).menu, 'settings')
})
