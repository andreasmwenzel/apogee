import test from 'node:test'
import assert from 'node:assert/strict'
import { loadProfile } from '../src/app/profile.js'
import { changeSetting } from '../src/app/settings.js'
import { design, emptyDesign } from '../src/vehicle/parts.js'

function memory(initial) {
  const data = new Map([['apogee-v1', JSON.stringify(initial)]])
  return {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  }
}

test('a new pilot gets an empty manual career even without browser storage', () => {
  for (const storage of [undefined, { getItem: () => 'broken JSON' }]) {
    const profile = loadProfile(storage)
    assert.equal(profile.state.career, true)
    assert.equal(profile.state.view, 'build')
    assert.equal(profile.state.pilot, 'manual')
    assert.deepEqual(profile.state.config, emptyDesign())
    profile.save()
  }
})

test('old stock vehicles are retired while explicitly built copies survive', () => {
  const sandbox = { name: 'Kestrel I', config: design() }
  const profile = loadProfile(memory(sandbox), new URLSearchParams('mode=sandbox'))
  assert.deepEqual(profile.state.config, emptyDesign())
  const saved = memory({ workshops: { sandbox: { ...sandbox, manual: true } } })
  assert.deepEqual(loadProfile(saved).loadWorkshop(false).config, sandbox.config)
})

test('career and sandbox drafts are independent and room scale overrides stay local', () => {
  const storage = memory()
  const profile = loadProfile(storage)
  const draft = { ...emptyDesign(), pod: 0 }
  Object.assign(profile.state, { name: 'Draft', config: draft })
  profile.save()
  Object.assign(profile.state, { career: false, name: 'Rescue', config: design(), scale: 1.25 })
  profile.save()
  const invited = loadProfile(storage, new URLSearchParams('mode=career&scale=full'))
  assert.equal(invited.state.scale, 'full')
  assert.deepEqual(invited.state.config, draft)
  const sandbox = loadProfile(storage).state
  assert.equal(sandbox.scale, 1.25)
  assert.equal(sandbox.name, 'Rescue')
  assert.deepEqual(sandbox.config, design())
})

test('boarding another craft preserves the whole workshop world while saving new progress', () => {
  const storage = memory()
  const profile = loadProfile(storage)
  const workshop = { name: 'Workshop', site: 2, config: emptyDesign(), scale: 1, offset: 0.3, rotation: true }
  Object.assign(profile.state, {
    name: 'Flyby',
    site: 6,
    scale: 1.25,
    offset: 2,
    rotation: false,
    best: 5000,
  })
  profile.save(workshop)
  const restored = loadProfile(storage).state
  for (const key of Object.keys(workshop)) assert.deepEqual(restored[key], workshop[key], key)
  assert.equal(restored.best, 5000)
})

test('scale and rotation restart only idle worlds, while an in-flight pilot can change assist', () => {
  const calls = []
  const s = { view: 'map', mapMode: 'surface', scale: 1, rotation: true }
  const host = {
    s,
    newSession: () => calls.push('reset'),
    focus: (mode) => calls.push(mode),
    save() {},
    render() {},
    settings() {},
    send: (...command) => calls.push(command),
  }
  assert.equal(changeSetting('unrelated', host), false)
  changeSetting('scale-full', host)
  assert.equal(s.scale, 'full')
  changeSetting('rotateOff', host)
  assert.equal(s.rotation, false)
  s.count = 3
  changeSetting('scale-1', host)
  s.count = 0
  s.f = {}
  changeSetting('rotateOn', host)
  changeSetting('assist', host)
  assert.equal(s.scale, 'full')
  assert.equal(s.rotation, false)
  assert.deepEqual(calls, ['reset', 'surface', 'reset', 'surface', ['pilot', true]])
})

test('EVA crew wraps both ways and persists separately from the active flight', () => {
  const storage = memory({ explorer: 'unknown' })
  const { state: s, save } = loadProfile(storage)
  assert.equal(s.explorer, 'terran')
  s.f = { eva: true, walk: { x: 4, z: 1 }, samples: [6] }
  const flight = structuredClone(s.f)
  const host = { s, save, render() {} }
  changeSetting('crewPrev', host)
  assert.equal(loadProfile(storage).state.explorer, 'luma')
  changeSetting('crewNext', host)
  assert.equal(loadProfile(storage).state.explorer, 'terran')
  assert.deepEqual(s.f, flight)
})
