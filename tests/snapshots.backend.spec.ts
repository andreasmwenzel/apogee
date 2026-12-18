import { expect, test, vi } from 'vitest'
import { defineTestApp } from 'convex-test'
import { createHash } from 'node:crypto'
import schema from '../convex/schema.ts'
import * as players from '../convex/players.ts'
import * as systems from '../convex/systems.ts'
import * as snapshots from '../convex/snapshots.ts'
import * as rooms from '../convex/rooms.ts'
import { model } from '../src/flight/history.ts'
import { required } from '../src/required.ts'

const { api, internal, createTest } = defineTestApp({ schema }).defineModules({
  players,
  systems,
  snapshots,
  rooms,
})
const owner = { subject: 'user_one', client_id: 'client_test', sid: 'one' }
const run = 'first'
const secret = 'test-room-key'
async function setup(host = false) {
  vi.stubEnv('APOGEE_OWNER_ID', owner.subject)
  vi.stubEnv('WORKOS_CLIENT_ID', owner.client_id)
  vi.stubEnv('APOGEE_ROOM_KEY', secret)
  vi.stubEnv('APOGEE_GUEST_IDS', 'user_guest')
  const db = createTest()
  const login = db.withIdentity(owner)
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  expect(
    (await db.mutation(internal.players.migrateOwner, { workosId: 'user_guest', verified: true }))?.role,
  ).toBe('player')
  await login.mutation(api.systems.create, { name: 'Sky', mode: 'sandbox', host, primaryColor: 'red' })
  const { id, systemTime } = required((await login.query(api.systems.list))?.systems[0])
  await login.mutation(api.systems.open, { id, run })
  const file = (json: string) => db.run((ctx) => ctx.storage.store(new Blob([json])))
  return { db, login, id, systemTime, file }
}

test('Solo authenticates both phases, binds bytes to an intent and publishes immutable revisions', async () => {
  const { db, login, id, systemTime, file } = await setup()
  const { begin, commit, read } = api.snapshots
  const world = {
    fleet: { entries: [], serial: 0, clock: systemTime },
    offset: 0,
    progress: {
      orbits: [],
      medals: [],
      best: 0,
      science: 0,
      lab: { level: 1, best: 0, earned: [], balance: 0, launches: 0 },
    },
  }
  async function prepare(operation: string, base: number, fields: object = {}) {
    const json = JSON.stringify({
      format: 1,
      model,
      system: id,
      mode: 'sandbox',
      operation,
      world,
      workshop: '{"workshops":{},"blueprints":[]}',
      ...fields,
    })
    const args = {
      run,
      base,
      operation,
      bytes: Buffer.byteLength(json),
      digest: createHash('sha256').update(json).digest('hex'),
    }
    const result = await login.mutation(begin, args)
    const intent = required(result.intent)
    const prefix = 'apogee-1 ' + intent + '\n'
    const receipt = { run, intent, file: await file(prefix + json) }
    return { receipt, json, args, prefix }
  }
  const a = await prepare('a', 0)
  const b = await prepare('b', 0)
  await expect(login.mutation(begin, { ...a.args, bytes: 0 })).rejects.toThrow()
  await expect(db.mutation(begin, b.args)).rejects.toThrow()
  await expect(login.mutation(commit, { ...a.receipt, file: 'not-a-file' })).rejects.toThrow()
  await expect(login.mutation(commit, { ...a.receipt, file: b.receipt.file })).rejects.toThrow()
  await expect(
    login.mutation(commit, {
      ...a.receipt,
      file: await file(a.prefix + a.json.replace('sandbox', 'sandboz')),
    }),
  ).rejects.toThrow()
  expect(await login.mutation(commit, a.receipt)).toBe(1)
  expect(await login.mutation(commit, a.receipt)).toBe(1)
  expect(await login.mutation(begin, a.args)).toEqual({ revision: 1 })
  expect(await login.mutation(begin, b.args)).toEqual({ conflict: true })
  expect(await login.mutation(commit, b.receipt)).toBeNull()
  expect(await login.mutation(read, { run, revision: 1 })).toEqual({ revision: 1, json: a.json })
  expect(await login.mutation(read, { run, operation: 'missing' })).toBeNull()
  const later = { ...world, fleet: { ...world.fleet, clock: systemTime + 10 } }
  const c = await prepare('c', 1, { world: later })
  expect(await login.mutation(commit, c.receipt)).toBe(2)
  for (const [operation, fields] of [
    ['backward', {}],
    ['lost', { restoredFrom: 'no' }],
    ['wrong', { restoredFrom: 'c' }],
    ['target', { world: { ...later, segmentSnapshot: 'foreign' } }],
  ] as const) {
    const attempt = await prepare(operation, 2, fields)
    await expect(login.mutation(commit, attempt.receipt)).rejects.toThrow()
  }
  const d = await prepare('d', 2, { restoredFrom: 'a' })
  expect(await login.mutation(commit, d.receipt)).toBe(3)
  expect(await login.mutation(read, { run })).toEqual({ revision: 3, json: d.json })
  expect(
    await login.mutation(api.systems.checkpoint, { run, sequence: 1, systemTime: systemTime + 30 }),
  ).toBe(false)
  await login.mutation(api.systems.open, { id, run: 'replacement' })
  await expect(login.mutation(read, { run })).rejects.toThrow()
  await expect(login.mutation(commit, d.receipt)).rejects.toThrow()
})

test('only the leased server can save a Host room, including after the login ends', async () => {
  const { db, login, id, systemTime, file } = await setup(true)
  const { acquire, renew, upload, save } = api.rooms
  const args = { id, secret, writer: 'server', run }
  await expect(login.mutation(api.snapshots.read, { run })).rejects.toThrow()
  await expect(db.mutation(acquire, args)).rejects.toThrow()
  await expect(login.mutation(acquire, { ...args, secret: 'wrong' })).rejects.toThrow()
  const first = await login.mutation(acquire, args)
  expect(first.revision).toBe(0)
  const key = { id, secret, writer: args.writer, generation: first.generation }
  await expect(db.mutation(upload, { ...key, generation: 0 })).rejects.toThrow()
  await expect(login.mutation(acquire, { ...args, writer: 'other' })).rejects.toThrow()
  expect(await db.mutation(renew, { ...key, run })).toBe(true)
  expect(await db.mutation(upload, key)).toBeTruthy()
  const data = {
    ...key,
    base: 0,
    operation: 'flight',
    time: systemTime + 1,
    file: await file('test room'),
    rewind: false,
  }
  expect(await db.mutation(save, data)).toBe(1)
  expect(await db.mutation(save, data)).toBe(1)
  await expect(db.mutation(save, { ...data, operation: 'other' })).rejects.toThrow()
  await expect(db.mutation(save, { ...data, base: 1 })).rejects.toThrow()
  expect((await login.mutation(acquire, args)).json).toBe('test room')
  await login.mutation(api.systems.checkpoint, {
    run,
    systemTime,
    sequence: 1,
    presence: true,
    leaving: true,
  })
  expect(await db.mutation(renew, { ...key, run })).toBe(false)
  await login.mutation(api.players.signOut)
  expect(
    await db.mutation(save, { ...data, base: 1, operation: 'disconnect', file: await file('last') }),
  ).toBe(2)
  await db.mutation(renew, { ...key, release: true })
  await expect(db.mutation(upload, key)).rejects.toThrow()
})
