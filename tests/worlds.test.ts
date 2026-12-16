import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { is } from 'valibot'
import { archive } from '../server/archive.ts'
import { openWorld, type Client } from '../server/world.ts'
import { packet, type Room } from '../src/worlds/types.ts'
import { required } from '../src/required.ts'
import { design } from '../src/vehicle/parts.ts'

const launch = { type: 'launch', name: 'Morning star', site: 2, config: design(), auto: true }
const epoch = Date.UTC(2032, 2, 1) / 1000

function setup(path = ':memory:') {
  const db = archive(path)
  function connect(id: string) {
    let state: Room | undefined
    db.identify(id, id)
    const client: Client = {
      id,
      send(msg) {
        const copy: unknown = JSON.parse(JSON.stringify(msg))
        assert.ok(is(packet, copy))
        if (copy.type === 'room') state = copy.room
      },
    }
    return { ...client, room: () => required(state) }
  }
  const host = connect('host'),
    guest = connect('guest'),
    third = connect('third')
  db.create(host.id, 'Arcadia', epoch)
  const world = openWorld(db, db.worlds(host.id)[0], 2, (c) => world.leave(c))
  assert.equal(world.enter(host), undefined)
  return { host, guest, third, db, world }
}

await test('hosts control membership, assignment, time and launch permissions independently', (t) => {
  const { host, guest, third, world, db } = setup()
  t.after(db.close)
  assert.ok(world.enter(guest))
  assert.equal(world.command(host, { type: 'host' }), undefined)
  const code = required(host.room().invite)
  assert.ok(world.enter(guest, 'wrong'))
  assert.equal(world.enter(guest, code), undefined)
  assert.ok(world.enter(third, code))
  assert.equal(guest.room().invite, undefined)
  assert.deepEqual(guest.room().saves, [])
  assert.ok(world.command(guest, launch))
  assert.ok(world.command(guest, { type: 'grant', pilot: guest.id }))
  assert.ok(world.command(guest, { type: 'clock', rate: 25 }))
  assert.ok(world.command(host, { type: 'clock', rate: -1 }))
  assert.equal(world.command(host, launch), undefined)
  const ship = host.room().ships[0].id
  const control = { type: 'control', ship, command: 'throttle', value: 0 }
  assert.ok(world.command(guest, control))
  world.command(host, { type: 'assign', ship, pilot: guest.id })
  assert.ok(world.command(host, control))
  assert.ok(world.command(guest, { ...control, command: 'warp' }))
  assert.equal(world.command(guest, control), undefined)
  world.tick()
  world.publish()
  assert.equal(guest.room().time, epoch)
  assert.equal(guest.room().checkpoint?.flight?.throttle, 0)
  assert.equal(host.room().checkpoint, undefined)
  world.command(host, { type: 'remove', pilot: guest.id })
  assert.ok(!world.clients.has(guest))
  assert.ok(!world.accepts(code))
  assert.ok(world.enter(guest, code))
  assert.equal(host.room().ships[0].pilot, null)
  assert.deepEqual(db.worlds(guest.id), [])
})

await test('joining later keeps a common calendar. Guests can return only during hosting', (t) => {
  const { host, guest, world, db } = setup()
  t.after(db.close)
  world.command(host, { type: 'host' })
  world.enter(guest, host.room().invite)
  world.command(host, launch)
  world.command(host, { type: 'clock', rate: 5 })
  for (let i = 0; i < 100; i++) world.tick()
  world.command(host, { type: 'grant', pilot: guest.id })
  assert.equal(world.command(guest, launch), undefined)
  for (let i = 0; i < 180; i++) world.tick()
  world.command(host, { type: 'clock', rate: 0 })
  const a = required(host.room().checkpoint),
    b = required(guest.room().checkpoint)
  assert.ok(b.epoch > a.epoch)
  assert.equal(a.epoch + required(a.flight).t, host.room().time)
  assert.equal(b.epoch + required(b.flight).t, host.room().time)
  world.leave(guest)
  assert.equal(world.enter(guest), undefined)
  assert.equal(guest.room().checkpoint?.flight?.t, b.flight?.t)
  world.command(host, { type: 'host' })
  assert.ok(world.enter(guest))
  assert.equal(db.atlas(guest.id, '', Number.MAX_SAFE_INTEGER).flights.length, 0)
  world.command(host, { type: 'share' })
  const { flights } = db.atlas(guest.id, '', Number.MAX_SAFE_INTEGER)
  assert.equal(flights.length, 2)
  assert.equal(flights[0].launch, b.epoch)
  assert.ok(flights.every((f) => f.samples.length > 2 && Math.abs(Date.now() / 1000 - f.real) < 60))
  assert.ok(!('pilot' in flights[0]) && !('checkpoint' in flights[0]))
  world.command(host, { type: 'share' })
  assert.equal(db.atlas(guest.id, '', Number.MAX_SAFE_INTEGER).flights.length, 0)
})

await test('a cold restart preserves the original timeline alongside a private pre-session branch', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'apogee-world-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'test.sqlite')
  const { host, guest, world, db } = setup(path)
  world.command(host, launch)
  world.command(host, { type: 'share' })
  world.command(host, { type: 'host' })
  const save = host.room().saves[0]
  world.enter(guest, host.room().invite)
  world.command(host, { type: 'grant', pilot: guest.id })
  world.command(guest, launch)
  world.command(host, { type: 'clock', rate: 25 })
  for (let i = 0; i < 1100; i++) world.tick()
  world.leave(host)
  assert.equal(world.clients.size, 0)
  const fork = required(world.branch(save.id, 'Recovery'))
  db.close()
  const fresh = archive(path)
  t.after(fresh.close)
  const [branch, original] = fresh.worlds(host.id)
  assert.equal(fork, branch.id)
  assert.equal(branch.time, epoch)
  assert.ok(original.time > epoch)
  assert.ok(!branch.shared && original.shared)
  assert.equal(fresh.members(branch.id).length, 1)
  assert.equal(fresh.load(branch.id).length, 1)
  assert.equal(fresh.load(branch.id)[0].pilot, null)
  assert.equal(fresh.load(original.id).length, 2)
  const reopened = openWorld(fresh, original, 4, () => {})
  reopened.enter(host)
  assert.ok(host.room().paused && !host.room().hosting)
  assert.equal(host.room().checkpoint?.flight?.orbit, true)
  assert.equal(host.room().time, original.time)
  assert.equal(fresh.atlas(guest.id, '', Number.MAX_SAFE_INTEGER).flights.length, 2)
  assert.equal(fresh.branch(branch, save.id, 'not mine'), undefined)
})

await test('failed missions stay in the atlas and pagination never skips an intervening launch', (t) => {
  const { db, host, world } = setup()
  t.after(db.close)
  world.command(host, { ...launch, auto: false })
  world.command(host, { type: 'clock', rate: 25 })
  for (let i = 0; i < 45; i++) world.tick()
  world.command(host, { type: 'control', ship: host.room().ships[0].id, command: 'throttle', value: 0 })
  for (let i = 0; i < 200; i++) world.tick()
  world.command(host, { type: 'clock', rate: 0 })
  assert.equal(host.room().ships[0].status, 'lost')
  for (let i = 0; i < 16; i++) world.command(host, launch)
  const first = db.atlas(host.id, '', Number.MAX_SAFE_INTEGER)
  world.command(host, launch)
  const last = db.atlas(host.id, '', first.cursor)
  assert.equal(first.flights.length, 16)
  assert.equal(last.flights.length, 1)
  assert.equal(last.flights[0].status, 'lost')
  assert.equal(last.cursor, 0)
})

await test('publishing a paused edit does not mark it saved, and periodic saves cannot evict the host backup', (t) => {
  const { host, world, db } = setup()
  t.after(db.close)
  world.command(host, launch)
  world.command(host, { type: 'host' })
  const before = host.room().saves[0]
  assert.equal(
    world.command(host, { type: 'control', ship: host.room().ships[0].id, command: 'throttle', value: 0.37 }),
    undefined,
  )
  world.publish()
  world.flush()
  assert.equal(db.load(world.info.id)[0].checkpoint.flight?.throttle, 0.37)
  for (let i = 0; i < 9; i++) db.save(world.info, 'Periodic ' + i, 'periodic')
  const saves = db.saves(world.info.id)
  assert.equal(saves.length, 7)
  assert.deepEqual(saves.at(-1), before)
})

await test('a long coast retains ascent samples and has bounded history', (t) => {
  const { host, world, db } = setup()
  t.after(db.close)
  world.command(host, launch)
  world.command(host, { type: 'clock', rate: 25 })
  for (let i = 0; i < 1100; i++) world.tick()
  world.command(host, { type: 'clock', rate: 1000000 })
  for (let i = 0; i < 2400; i++) world.tick()
  world.persist()
  const [ship] = db.load(world.info.id)
  assert.equal(ship.status, 'orbit')
  assert.ok(ship.samples.length <= 1024)
  assert.ok(ship.samples.filter(([time]) => time < 300).length > 80)
})

await test('only one process may own the archive and invalid writes roll back the clock with the fleet', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'apogee-owner-'))
  const path = join(directory, 'test.sqlite')
  const { host, world, db } = setup(path)
  t.after(() => {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })
  assert.throws(() => archive(path), /locked/)
  world.command(host, launch)
  const [ship] = db.load(world.info.id)
  required(ship.checkpoint.flight).vx = Number.NaN
  assert.throws(() => db.persist({ ...world.info, time: epoch + 5 }, [ship]), /Invalid recorded ship/)
  assert.equal(db.worlds(host.id)[0].time, epoch)
  assert.ok(Number.isFinite(db.load(world.info.id)[0].checkpoint.flight?.vx))
})

await test('manual cutoff on an escape trajectory round trips through the wire and archive', (t) => {
  const { host, world, db } = setup()
  t.after(db.close)
  world.command(host, { ...launch, auto: false })
  world.command(host, { type: 'clock', rate: 25 })
  const ship = host.room().ships[0].id
  for (let i = 0; i < 320; i++) {
    world.tick()
    if (i === 254 || i === 289)
      assert.equal(world.command(host, { type: 'control', ship, command: 'stage' }), undefined)
  }
  assert.equal(world.command(host, { type: 'control', ship, command: 'throttle', value: 0 }), undefined)
  world.tick()
  world.publish()
  world.persist()
  assert.equal(db.load(world.info.id)[0].checkpoint.flight?.ascentLog?.cutAp, Number.MAX_VALUE)
})

await test('two pilots can rendezvous and only the donor can transfer fuel', (t) => {
  const { db, world, host, guest } = setup()
  t.after(db.close)
  world.command(host, { type: 'host' })
  world.enter(guest, host.room().invite)
  world.command(host, { type: 'grant', pilot: guest.id })
  world.command(host, launch)
  world.command(guest, { ...launch, config: { ...design(), target: 1.5 } })
  world.command(host, { type: 'clock', rate: 25 })
  for (let i = 0; i < 1200; i++) world.tick()
  world.command(host, { type: 'clock', rate: 0 })
  const [a, b] = host.room().ships
  assert.ok(a.coasting && b.coasting)
  const pair = { from: a.id, ship: b.id }
  const transfer = { type: 'donate', ...pair, kg: 10 }
  assert.ok(world.command(host, transfer))
  assert.equal(world.command(host, { type: 'approach', ...pair }), undefined)
  world.command(host, { type: 'clock', rate: 1000 })
  for (let i = 0; i < 10000; i++) {
    world.tick()
    if (i % 20 === 0) {
      world.publish()
      if (!host.room().checkpoint?.flight?.node) break
    }
  }
  world.command(host, { type: 'clock', rate: 0 })
  const [from, to] = host.room().ships
  assert.ok(world.command(guest, transfer))
  assert.equal(world.command(host, transfer), undefined)
  assert.equal(host.room().ships[0].fuel, from.fuel - 10)
  assert.equal(guest.room().ships[1].fuel, to.fuel + 10)
})
