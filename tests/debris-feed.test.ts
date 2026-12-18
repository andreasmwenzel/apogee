import { crossing } from './harness/launch/crossing.ts'
import { fixture } from './harness/launch/debris-field.ts'
import { command } from './harness/launch/mission.ts'
import { Replication } from '../src/cooperative/replication.ts'
import { visibleDebris } from '../src/flight/debris-view.ts'
import { DebrisView } from '../src/cooperative/debris-view.ts'
import { isUpdate } from '../src/cooperative/protocol.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DebrisFeed, type Fragment } from '../src/cooperative/debris-feed.ts'
import { stage, start, system } from '../src/flight/sim.ts'
import { design } from '../src/vehicle/parts.ts'
import { required } from '../src/required.ts'

const pilot = start(system(), 2, design())
stage(pilot)
const booster = required(pilot.released)[0]

function fragment(id: number, offset = 5000, speed = 0): Fragment {
  return {
    id,
    body: pilot.b.id,
    design: pilot.config,
    revision: 0,
    piece: {
      ...booster,
      x: pilot.x + offset,
      y: pilot.y,
      z: pilot.z,
      vx: pilot.vx + speed,
      vy: pilot.vy,
      vz: pilot.vz,
    },
  }
}

await test('a late join receives the whole field in bounded slices, starting with predicted encounters', () => {
  const field = new Map<number, Fragment>()
  for (let i = 1; i <= 1024; i++) field.set(i, fragment(i))
  field.set(1023, fragment(1023, 350))
  field.set(1024, fragment(1024, 3000, -2000))
  const feed = new DebrisFeed()
  const ids: number[] = []
  for (let tick = 0; tick < 600; tick += 6) {
    const packet = feed.take(field, pilot, tick)
    if (!packet) break
    assert.ok(Buffer.byteLength(JSON.stringify(packet)) <= 16 * 1024)
    ids.push(...packet.put.map((p) => p.id))
  }
  assert.deepEqual(ids.slice(0, 2), [1024, 1023])
  assert.equal(ids.length, 1024)
  assert.equal(new Set(ids).size, 1024)
  assert.equal(feed.take(field, pilot, 600), undefined)
})

await test('a blocked recipient catches up to the latest rebound and removal independently', () => {
  const slow = new DebrisFeed(),
    fast = new DebrisFeed()
  const a = fragment(1),
    b = fragment(2)
  const field = new Map([
    [a.id, a],
    [b.id, b],
  ])
  slow.take(field, pilot, 0)
  fast.take(field, pilot, 0)
  a.piece.vx += 10
  a.revision++
  assert.deepEqual(fast.take(field, pilot, 6), { put: [a], remove: [] })
  a.piece.vx -= 35
  a.revision++
  field.delete(b.id)
  const packet = required(slow.take(field, pilot, 60))
  assert.deepEqual(packet, { put: [a], remove: [2] })
  assert.equal(packet.put[0].piece.vx, pilot.vx - 25)
  assert.deepEqual(fast.take(field, pilot, 60), packet)
  assert.equal(slow.take(field, pilot, 66), undefined)
  assert.deepEqual(slow.take(field, pilot, 1860), { put: [a], remove: [] })
})

await test('an impact gets through a backlog and unseen removals generate no traffic', () => {
  const field = new Map<number, Fragment>()
  for (let i = 1; i <= 128; i++) field.set(i, fragment(i))
  const feed = new DebrisFeed()
  const first = required(feed.take(field, pilot, 0))
  const hit = first.put[0]
  hit.piece.hit = hit.piece.age
  hit.revision++
  field.delete(128)
  const next = required(feed.take(field, pilot, 6))
  assert.equal(next.put[0].id, hit.id)
  assert.deepEqual(next.remove, [])
  field.clear()
  const gone = required(feed.take(field, pilot, 12))
  assert.deepEqual(
    gone.remove,
    [...first.put, ...next.put.slice(1)].map((p) => p.id),
  )
  assert.deepEqual(gone.put, [])
  assert.equal(feed.take(field, pilot, 18), undefined)
})

await test('distant debris makes progress under continuous nearby releases', () => {
  const feed = new DebrisFeed()
  const field = new Map([[1, fragment(1)]])
  let id = 2
  for (let tick = 0; tick <= 180; tick += 6) {
    for (let i = 0; i < 40; i++) {
      field.set(id, fragment(id, 30))
      id++
    }
    if (feed.take(field, pilot, tick)?.put.some((p) => p.id === 1)) return
  }
  assert.fail('far fragment never arrived')
})

function oversizedFragment() {
  const big = fragment(1)
  big.design = {
    ...big.design,
    nodes: Array.from({ length: 128 }, () => ({
      slot: 'tank',
      index: 0,
      sides: [],
      fills: Array<number>(80).fill(1),
    })),
  }
  assert.ok(Buffer.byteLength(JSON.stringify(big)) > 16 * 1024)
  return big
}

await test('continuous removals cannot starve an oversized hazard', () => {
  const feed = new DebrisFeed()
  const field = new Map<number, Fragment>()
  for (let id = 2; id <= 32; id++) field.set(id, fragment(id))
  for (let tick = 0; tick < 60; tick += 6) feed.take(field, pilot, tick)
  field.set(1, oversizedFragment())
  const removed: number[] = []
  const arrivals: number[] = []
  for (let i = 0; i < 31; i++) {
    field.delete(i + 2)
    const packet = required(feed.take(field, pilot, 60 + i * 6))
    removed.push(...packet.remove)
    if (packet.put.length) {
      assert.deepEqual(packet.remove, [])
      assert.ok(i <= 20)
      arrivals.push(...packet.put.map((f) => f.id))
    }
  }
  assert.deepEqual(arrivals, [1])
  assert.deepEqual(
    removed,
    Array.from({ length: 31 }, (_, i) => i + 2),
  )
})

await test('a design larger than the allowance travels alone and cannot block later spawns', () => {
  const big = oversizedFragment()
  const small = fragment(2)
  const field = new Map([
    [1, big],
    [2, small],
  ])
  const feed = new DebrisFeed()
  assert.deepEqual(feed.take(field, undefined, 0)?.put, [big])
  assert.deepEqual(feed.take(field, undefined, 6)?.put, [small])
})

await test('mass expiry is paged alongside new releases without dropping or repeating IDs', () => {
  const feed = new DebrisFeed()
  const field = new Map<number, Fragment>()
  for (let i = 1000; i < 2024; i++) field.set(i, fragment(i))
  for (let tick = 0; tick < 600; tick += 6) feed.take(field, pilot, tick)
  const ids = new Set(field.keys())
  field.clear()
  field.set(2024, fragment(2024, 50))
  for (let tick = 600; tick < 660; tick += 6) {
    const packet = feed.take(field, pilot, tick)
    if (!packet) break
    assert.ok(Buffer.byteLength(JSON.stringify(packet)) <= 16 * 1024)
    if (tick === 600) assert.equal(packet.put[0].id, 2024)
    for (const id of packet.remove) assert.ok(ids.delete(id))
  }
  assert.equal(ids.size, 0)
})

await test('a released motor still strikes the remaining pilot after disconnect or retirement', () => {
  for (const leave of [true, false]) {
    const { room, step, b } = crossing()
    const rep = new Replication(room)
    const view = new DebrisView()
    let struck = 0
    let initial = 0
    for (let i = 0; i < 300; i++) {
      if (i === 90) {
        if (leave) room.leave(1)
        else command(room, required(room.members.get(1)), 'retire')
      }
      step()
      rep.publish(
        (m) => m.id === 2 && (i < 160 || i >= 180),
        (_, msg) => {
          const data: unknown = JSON.parse(JSON.stringify(msg))
          assert.ok(isUpdate(data))
          assert.equal(data.state?.flight?.released, undefined)
          view.receive(data)
          view.frame(b, data.tick)
          if (data.tick === 66) {
            initial = required(data.debris).put[0].id
            assert.equal(view.size, 2)
            assert.equal(visibleDebris(b)?.length, 2)
          }
          if (data.contacts) {
            assert.ok(data.contacts.includes(2))
            assert.ok(data.debris?.put.some((f) => f.id === initial && f.piece.hit != null))
            struck = data.tick
          }
        },
      )
    }
    assert.ok(b.capsule)
    assert.equal(struck, 186)
    assert.equal(view.size, 2)
    assert.ok(!room.debris.field(room.active()).has(initial))
  }
})

await test('replacing a pilot preserves room IDs and the new pilot receives every piece', () => {
  const { room, rep, inject, replace } = fixture()
  inject(1024)
  const ids = [...room.debris.field(room.active()).keys()]
  replace()
  const view = new DebrisView()
  const received = new Set<number>()
  for (let i = 0; i < 300; i++) {
    room.step()
    rep.publish(
      (m) => m.id === 8,
      (_, msg) => {
        const data: unknown = JSON.parse(JSON.stringify(msg))
        assert.ok(isUpdate(data))
        view.receive(data)
        for (const row of data.debris?.put ?? []) received.add(row.id)
      },
    )
  }
  assert.equal(view.size, 1024)
  assert.deepEqual(received, new Set(ids))
})

await test('only the current camera subject draws the room field across switches and removal', () => {
  const view = new DebrisView()
  const ships = [1, 2, 3].map(() => ({ ...pilot, released: undefined }))
  const part = fragment(1, 50)
  view.receive({ tick: 0, debris: { put: [part], remove: [] } })
  for (const f of [...ships, ships[0]]) {
    view.frame(f, 0)
    assert.deepEqual(
      ships.flatMap((ship) => visibleDebris(ship) ?? []),
      [part.piece],
    )
    assert.equal(visibleDebris(f)?.[0], part.piece)
  }
  view.receive({ tick: 1, debris: { put: [], remove: [1] } })
  view.frame(ships[1], 1)
  assert.deepEqual(
    ships.flatMap((ship) => visibleDebris(ship) ?? []),
    [],
  )
  view.frame(undefined, 2)
  assert.equal(visibleDebris(ships[1]), undefined)
})
