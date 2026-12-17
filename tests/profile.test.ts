import { start, system } from '../src/flight/sim.ts'
import { newWalk } from '../src/flight/eva.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadProfile } from '../src/app/profile.ts'
import { changeSetting } from '../src/app/settings.ts'
import { design, emptyDesign } from '../src/vehicle/parts.ts'

function memory(initial?: unknown) {
  const data = new Map<string, string>()
  if (initial !== undefined) data.set('apogee-v1', JSON.stringify(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  }
}

await test('a new pilot gets an empty manual career even without browser storage', () => {
  for (const storage of [undefined, { getItem: () => 'broken JSON' }]) {
    const profile = loadProfile(storage)
    assert.equal(profile.state.career, true)
    assert.equal(profile.state.view, 'build')
    assert.equal(profile.state.pilot, 'manual')
    assert.deepEqual(profile.state.config, emptyDesign())
    profile.save()
  }
})

await test('old stock vehicles are retired while explicitly built copies survive', () => {
  const sandbox = { name: 'Kestrel I', config: design() }
  const profile = loadProfile(memory(sandbox), new URLSearchParams('mode=sandbox'))
  assert.deepEqual(profile.state.config, emptyDesign())
  const saved = memory({ workshops: { sandbox: { ...sandbox, manual: true } } })
  assert.deepEqual(loadProfile(saved).loadWorkshop(false).config, sandbox.config)
})

await test('only legacy or unknown workshop locations infer the view from the vehicle', () => {
  const sandbox = new URLSearchParams('mode=sandbox')
  const config = design()
  const legacy = loadProfile(memory({ config, pilot: 'coach' }), sandbox).state
  assert.equal(legacy.view, 'pad')
  assert.equal(legacy.pilot, 'coach')
  assert.deepEqual(legacy.config, config)
  for (const location of [undefined, 'map', 'flight', 42]) {
    const read = (config: ReturnType<typeof design>) =>
      loadProfile(memory({ workshops: { sandbox: { config, location } } }), sandbox).state
    assert.equal(read(config).view, 'pad')
    assert.equal(read(emptyDesign()).view, 'build')
  }
})

await test('a map or cockpit save leaves a complete workshop draft in the VAB', () => {
  const storage = memory()
  const profile = loadProfile(storage, new URLSearchParams('mode=sandbox'))
  const config = design()
  Object.assign(profile.state, { config, view: 'map' })
  profile.save()
  assert.equal(loadProfile(storage).state.view, 'build')
  const workshop = { ...profile.state }
  Object.assign(profile.state, { view: 'pad', config: emptyDesign() })
  profile.save(workshop)
  const restored = loadProfile(storage).state
  assert.equal(restored.view, 'build')
  assert.deepEqual(restored.config, config)
})

await test('changing assistance keeps the previous choice on an unopened legacy draft', () => {
  assert.equal(loadProfile(memory({ pilot: 'assist' })).state.pilot, 'assist')
  const storage = memory({
    pilot: 'coach',
    workshops: { career: { config: emptyDesign() }, sandbox: { config: design() } },
  })
  const profile = loadProfile(storage)
  profile.state.pilot = 'manual'
  profile.save()
  assert.equal(loadProfile(storage).state.pilot, 'manual')
  assert.equal(loadProfile(storage, new URLSearchParams('mode=sandbox')).state.pilot, 'coach')
})

await test('career and sandbox drafts are independent and room scale overrides stay local', () => {
  const storage = memory()
  const profile = loadProfile(storage)
  const draft = { ...emptyDesign(), pod: 0 }
  Object.assign(profile.state, { name: 'Draft', config: draft, pilot: 'coach' })
  profile.save()
  assert.equal(profile.loadWorkshop(false).pilot, 'manual')
  Object.assign(profile.state, {
    career: false,
    name: 'Rescue',
    config: design(),
    scale: 1.25,
    workshopView: 'pad',
    pilot: 'assist',
  })
  profile.save()
  const invited = loadProfile(storage, new URLSearchParams('mode=career&scale=full'))
  assert.equal(invited.state.scale, 'full')
  assert.equal(invited.state.view, 'build')
  assert.equal(invited.state.pilot, 'coach')
  assert.deepEqual(invited.state.config, draft)
  const sandbox = loadProfile(storage).state
  assert.equal(sandbox.scale, 1.25)
  assert.equal(sandbox.view, 'pad')
  assert.equal(sandbox.pilot, 'assist')
  assert.equal(sandbox.name, 'Rescue')
  assert.deepEqual(sandbox.config, design())
})

await test('boarding another craft preserves the whole workshop world while saving new progress', () => {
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
  assert.partialDeepStrictEqual(restored, workshop)
  assert.equal(restored.best, 5000)
})

await test('scale and rotation restart only idle worlds, while an in-flight pilot can change assist', () => {
  const calls: (string | [string, boolean])[] = []
  const s: Parameters<typeof changeSetting>[1]['s'] = {
    f: null,
    view: 'map',
    mapMode: 'surface',
    scale: 1,
    rotation: true,
  }
  const host = {
    s,
    newSession: () => calls.push('reset'),
    focus: (mode: string) => calls.push(mode),
    save() {},
    render() {},
    settings() {},
    send: (...command: [string, boolean]) => calls.push(command),
  }
  assert.equal(changeSetting('unrelated', host), false)
  changeSetting('scale-full', host)
  assert.equal(s.scale, 'full')
  changeSetting('rotateOff', host)
  assert.equal(s.rotation, false)
  s.f = {}
  changeSetting('scale-1', host)
  changeSetting('rotateOn', host)
  changeSetting('assist', host)
  assert.equal(s.scale, 'full')
  assert.equal(s.rotation, false)
  assert.deepEqual(calls, ['reset', 'surface', 'reset', 'surface', ['pilot', true]])
})

await test('EVA crew wraps both ways and persists separately from the active flight', () => {
  const storage = memory({ explorer: 'unknown' })
  const { state: s, save } = loadProfile(storage)
  assert.equal(s.explorer, 'terran')
  s.f = start(system(), 6, design())
  s.f.eva = true
  s.f.walk = { ...newWalk(), x: 4, z: 1 }
  s.f.samples = [6]
  const flight = structuredClone(s.f)
  const host = {
    s,
    save,
    render() {},
    send: assert.fail,
    settings: assert.fail,
    focus: assert.fail,
    newSession: assert.fail,
  }
  changeSetting('crewPrev', host)
  assert.equal(loadProfile(storage).state.explorer, 'luma')
  changeSetting('crewNext', host)
  assert.equal(loadProfile(storage).state.explorer, 'terran')
  assert.deepEqual(s.f, flight)
})

await test('hosted settings override room links and each system keeps its draft separate', () => {
  const storage = memory({ pilot: 'assist', scale: 'full' })
  const system = {
    id: 'one',
    name: 'One',
    mode: 'career',
    pilot: 'Nova',
    theme: 'cobalt',
    primaryColor: 'red',
    systemTime: 100,
    scale: 1,
    rotation: true,
  } as const
  const params = new URLSearchParams('mode=sandbox&scale=full')
  const first = loadProfile(storage, params, system)
  assert.equal(first.state.career, true)
  assert.equal(first.state.pilot, 'manual')
  assert.equal(first.state.scale, 1)
  assert.deepEqual(first.state.config, { ...emptyDesign(), paint: 2 })
  first.state.config = { ...emptyDesign(), pod: 0 }
  first.save()
  const next = loadProfile(storage, params, { ...system, id: 'two', primaryColor: 'green' })
  assert.deepEqual(next.state.config, { ...emptyDesign(), paint: 4 })
  assert.equal(loadProfile(storage, params, { ...system, theme: 'mint' }).state.config.paint, 0)
  assert.equal(loadProfile(storage, params, system).state.config.pod, 0)
  assert.equal(loadProfile(storage).state.pilot, 'assist')
})
