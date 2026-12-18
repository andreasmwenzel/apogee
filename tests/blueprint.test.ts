import assert from 'node:assert/strict'
import test from 'node:test'
import { fourBoosters } from '../scripts/four-boosters.ts'
import { createSession } from '../src/flight/session.ts'
import { Spacecraft, writeBlueprint, readBlueprint } from '../src/vehicle/blueprint.ts'
import { compile, hardware, place, quickPoint } from '../src/vehicle/assembly.ts'
import { emptyDesign, type Design } from '../src/vehicle/parts.ts'
import { available, partById } from '../src/vehicle/catalog.ts'

function fly(config: Design) {
  const session = createSession()
  assert.ok(session.dispatch({ type: 'launch', value: { site: 2, config } }))
  for (let i = 0; i < 600; i++) session.tick()
  assert.ok(session.dispatch({ type: 'stage' }))
  for (let i = 0; i < 600; i++) session.tick()
  assert.equal(session.state.f?.released?.length, 4)
  return session.snapshot()
}

await test('separator-first script and booster-first quick fit fly the same two burns', () => {
  let manual = emptyDesign()
  for (const id of [
    'pod-scout',
    'chute-parachute',
    'separator-inline-separator',
    'tank-t-64',
    'engine-vector',
    'boost-twin-18',
    'separator-radial-separator',
  ]) {
    const part = partById(id)
    assert.ok(part)
    const next = place(manual, part, quickPoint(manual, part), 4)
    assert.ok(next)
    manual = next
  }
  const scripted = readBlueprint(writeBlueprint('Quartet', fourBoosters())).config
  assert.deepEqual(scripted, manual)
  assert.deepEqual(compile(scripted), compile(manual))
  assert.deepEqual(fly(scripted), fly(manual))
})

await test('named radial tanks support engines and mirrored accessories through a file', () => {
  const craft = new Spacecraft()
    .stack('pod', 'pod-scout')
    .stack('tank', 'tank-t-64')
    .stack('engine', 'engine-vector')
    .attach('aux', 'tank-t-12', 'tank', { angle: 0, at: 0.45, copies: 2 })
    .attach('pump', 'engine-swift', 'aux')
    .attach('fins', 'fins-delta', 'aux', { at: 0, angle: Math.PI })
    .attach('joint', 'separator-radial-separator', 'aux')
  craft.fill('aux', 75).fill('aux', 20, 1).pump('aux', 'tank')
  assert.throws(() => craft.pump('tank', 'aux'))
  const design = craft.build()
  assert.equal(design.pipes?.length, 2)
  assert.deepEqual(design.nodes?.[1].sides[0].fills, [75, 20])
  design.fill = 50
  design.stageOrder = [['i1'], ['d1', 'i0']]
  assert.deepEqual(readBlueprint(writeBlueprint('Twin', design)).config, design)
  assert.equal(design.nodes?.[1].sides[1].copies, 2)
  assert.throws(() => craft.attach('again', 'engine-titan', 'aux'))
  assert.deepEqual(craft.build().fill, undefined)
})

await test('failed construction leaves previously named parts usable', () => {
  const s = new Spacecraft().stack('pod', 'pod-scout')
  assert.throws(() => s.stack('pod', 'tank-t-64'))
  assert.throws(() => s.build())
  assert.throws(() => s.attach('aux', 'boost-twin-18', 'missing'))
  assert.throws(() => s.stack('tank', 'tank-fiction'))
  s.stack('tank', 'tank-t-64')
  for (const at of [NaN, -1, 2]) assert.throws(() => s.attach('fin', 'fins-delta', 'tank', { angle: 0, at }))
  for (let i = 0; i < 30; i++) s.stack('tank' + i, 'tank-t-64')
  assert.throws(() => s.stack('overflow', 'engine-vector'))
})

await test('malformed or silently repaired hardware cannot enter the library', () => {
  const text = writeBlueprint('Quartet', fourBoosters())
  for (const bad of [
    text.replace('pod-scout', 'pod-unknown'),
    text.replace('"at": 0.5', '"at": 9'),
    text.replace('"copies": 4', '"copies": 3'),
    text.replace('"separator": 1', '"separator": -1'),
  ]) {
    assert.notEqual(text, bad)
    assert.throws(() => readBlueprint(bad))
  }
})

await test('every physical catalogue item survives construction and file exchange', () => {
  const mount = { at: 0.5, angle: 0, copies: 4 }
  for (const item of available()) {
    const { slot, id } = item
    if (id === 'fins-clean') continue // The editor uses Clean to remove fins.
    const craft = new Spacecraft()
      .stack('pod', slot === 'pod' ? id : 'pod-scout')
      .stack('core', slot === 'tank' ? id : 'tank-t-64')
      .stack('main', slot === 'engine' ? id : 'engine-vector')
    if (slot === 'separator' && !item.radial) craft.attach('joint', id, 'pod')
    else if (slot === 'separator' || slot === 'boost') {
      craft
        .attach('joint', slot === 'separator' ? id : 'separator-radial-separator', 'core', mount)
        .attach('aux', slot === 'boost' ? id : 'boost-twin-18', 'joint')
    } else if (slot === 'chute') craft.attach('recovery', id, 'pod', { copies: 4 })
    else if (slot === 'utility' || slot === 'fins') craft.attach('accessory', id, 'core', mount)
    const design = craft.build()
    assert.ok(
      hardware(design).some((p) => p.id === id),
      id,
    )
    assert.deepEqual(readBlueprint(writeBlueprint(id, design)).config, design, id)
  }
})

await test('export accepts exactly the names import can read', () => {
  const craft = fourBoosters()
  for (const name of ['', '   ', 'x'.repeat(81)]) assert.throws(() => writeBlueprint(name, craft))
  for (const name of ['X', 'x'.repeat(80)])
    assert.equal(readBlueprint(writeBlueprint(name, craft)).name, name)
})

await test('nested recipes isolate local handles and failed installations roll back', () => {
  const stage = (craft: Spacecraft) => {
    craft.stack('tank', 'tank-t-64').stack('engine', 'engine-vector')
    craft.install(
      'equipment',
      (s) => {
        s.attach('rcs', 'utility-surge-rcs', 'host', { at: 0.5, angle: 0, copies: 2 })
      },
      { host: 'tank' },
    )
  }
  const craft = new Spacecraft()
    .stack('pod', 'pod-scout')
    .install('upper', stage)
    .attach('joint', 'separator-inline-separator', 'upper/engine')
    .install('lower', stage)
    .fill('upper/tank', 75)
    .fill('lower/tank', 50)
  const before = craft.build()
  assert.throws(() => craft.install('upper', stage))
  assert.throws(() =>
    craft.install(
      'extra',
      (s) => {
        s.fill('inlet', 10)
        s.attach('x', 'missing', 'inlet')
      },
      { inlet: 'upper/tank' },
    ),
  )
  assert.throws(() =>
    craft.install('extra', (s) => {
      s.fill('lower/tank', 20)
    }),
  )
  assert.deepEqual(craft.build(), before)
  craft.install(
    'extra',
    (s) => {
      s.fill('supply', 45).fill('target', 85)
    },
    { supply: 'lower/tank', target: 'upper/tank' },
  )
  const config = craft.build()
  assert.notDeepEqual(config, before)
  assert.deepEqual(readBlueprint(writeBlueprint('Two stages', config)).config, config)
})
