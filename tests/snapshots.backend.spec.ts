import { expect, test, vi } from 'vitest'
import { defineTestApp } from 'convex-test'
import { createHash } from 'node:crypto'
import schema from '../convex/schema.ts'
import * as players from '../convex/players.ts'
import * as systems from '../convex/systems.ts'
import * as snapshots from '../convex/snapshots.ts'
import * as rooms from '../convex/rooms.ts'
import * as friends from '../convex/friends.ts'
import * as chat from '../convex/chat.ts'
import * as visits from '../convex/visits.ts'
import { model } from '../src/flight/history.ts'
import { required } from '../src/required.ts'

const { api, internal, createTest } = defineTestApp({ schema }).defineModules({
  players,
  systems,
  snapshots,
  rooms,
  friends,
  visits,
  chat,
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
  await login.mutation(api.systems.create, {
    name: 'Sky',
    mode: 'sandbox',
    shared: host,
    primaryColor: 'red',
  })
  const { id, systemTime } = required((await login.query(api.systems.list))?.systems[0])
  await login.mutation(api.systems.open, { id, run })
  const file = (json: string) => db.run((ctx) => ctx.storage.store(new Blob([json])))
  return { db, login, id, systemTime, file }
}

test('Personal authenticates both phases, binds bytes to an intent and publishes immutable revisions', async () => {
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

test('only the leased server can save a Shared system, including after the login ends', async () => {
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

test('Personal admission, stale transfers and a lost acknowledgement preserve a single writer', async () => {
  const { db, login, id, systemTime, file } = await setup()
  const { guest } = await befriend({ db, login, id })
  const { allow, request, inbox, decision, answer, destination, resolve } = api.visits
  expect(await login.mutation(allow, { run, enabled: true })).toBe(true)
  expect(await login.mutation(request, { system: id })).toBeNull()
  await expect(guest.mutation(allow, { run, enabled: false })).rejects.toThrow()
  const first = required((await guest.mutation(request, { system: id }))?.ticket)
  expect((await guest.mutation(request, { system: id }))?.ticket).toBe(first)
  expect(await guest.query(decision, { ticket: first })).toBe('pending')
  expect(await login.query(decision, { ticket: first })).toBe('closed')
  expect((await login.query(inbox, { run }))[0].id).toBe(first)
  expect(await login.mutation(answer, { run, ticket: first, accept: false })).toBe(true)
  expect(await guest.query(decision, { ticket: first })).toBe('closed')
  const second = required((await guest.mutation(request, { system: id }))?.ticket)
  await login.mutation(allow, { run, enabled: false })
  expect(await guest.query(decision, { ticket: second })).toBe('closed')
  expect(await guest.mutation(request, { system: id })).toBeNull()
  const fresh = required(await login.mutation(allow, { run, enabled: true }))
  expect(fresh).toBe(true)
  const ticket = required((await guest.mutation(request, { system: id }))?.ticket)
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
  const json = JSON.stringify({
    format: 1,
    model,
    system: id,
    mode: 'sandbox',
    operation: 'pad',
    world,
    workshop: '{"workshops":{},"blueprints":[]}',
  })
  const start = await login.mutation(api.snapshots.begin, {
    run,
    operation: 'pad',
    base: 0,
    bytes: Buffer.byteLength(json),
    digest: createHash('sha256').update(json).digest('hex'),
  })
  const intent = required(start.intent)
  await login.mutation(api.snapshots.commit, {
    run,
    intent,
    file: await file('apogee-1 ' + intent + '\n' + json),
  })
  const args = { run, ticket, attempt: 'old', accept: true }
  expect(await login.mutation(answer, args)).toBe(true)
  expect(await guest.query(decision, { ticket })).toBe('joining')
  const change = { attempt: 'old', ticket, head: 'pad' }
  const writer = { id, secret, writer: 'test' }
  const staged = await login.mutation(api.rooms.acquire, { ...writer, run, transition: change })
  expect(staged.personal?.json).toBe(json)
  const auth = { ...writer, generation: staged.generation }
  const save = {
    ...auth,
    base: 1,
    operation: 'takeover',
    time: systemTime,
    file: await file('room'),
    rewind: false,
    transfer: { run, change },
  }
  expect((await login.mutation(resolve, { run, ticket, attempt: 'old', failed: true })).server).toBe(false)
  expect(await guest.query(decision, { ticket })).toBe('failed')
  expect((await guest.mutation(request, { system: id }))?.ticket).toBe(ticket)
  expect(await guest.query(decision, { ticket })).toBe('pending')
  await expect(db.mutation(api.rooms.save, save)).rejects.toThrow()
  expect(await login.mutation(answer, { ...args, attempt: 'new' })).toBe(true)
  change.attempt = 'new'
  expect(await db.mutation(api.rooms.save, save)).toBe(2)
  expect((await login.mutation(resolve, { run, ticket, attempt: 'new' })).server).toBe(true)
  await expect(login.mutation(api.snapshots.read, { run })).rejects.toThrow()
  expect(await guest.query(decision, { ticket })).toBe('accepted')
  await expect(guest.mutation(destination, { secret: 'bad', ticket })).rejects.toThrow()
  expect(await login.mutation(destination, { secret, ticket })).toBeNull()
  expect(await guest.mutation(destination, { secret, ticket, inspect: true })).toEqual({ id, shared: false })
  expect(await guest.mutation(destination, { secret, ticket })).toEqual({ id, shared: false })
  expect(await guest.mutation(destination, { secret, ticket })).toBeNull()
  const returned = json.replace('"pad"', '"home"')
  const finish = { ...auth, base: 2, files: [await file(returned)] }
  await expect(db.mutation(api.rooms.finish, { ...finish, base: 1 })).rejects.toThrow()
  expect(await db.mutation(api.rooms.renew, { ...auth, replaceWriter: 'replacement' })).toBe(true)
  await expect(db.mutation(api.rooms.finish, finish)).rejects.toThrow()
  expect(await db.mutation(api.rooms.finish, { ...finish, writer: 'replacement' })).toBe(true)
  await expect(db.mutation(api.rooms.renew, auth)).rejects.toThrow()
  expect((await login.mutation(api.snapshots.read, { run }))?.json).toBe(returned)
  expect((await login.mutation(api.snapshots.read, { run, operation: 'pad' }))?.json).toBe(json)
})

test('Shared can be opened by a signed-in invitee without the owner, never rewound', async () => {
  const { db, login, id, systemTime, file } = await setup(true)
  const { guest } = await befriend({ db, login, id })
  const ticket = required((await guest.mutation(api.visits.request, { system: id }))?.ticket)
  expect(await guest.mutation(api.visits.destination, { secret, ticket })).toEqual({ id, shared: true })
  const writer = { id, secret, writer: 'server' }
  const { generation } = await guest.mutation(api.rooms.acquire, { ...writer, run: '', guest: true })
  await expect(
    db.mutation(api.rooms.save, {
      ...writer,
      generation,
      base: 0,
      time: systemTime,
      operation: 'wrong',
      file: await file('room'),
      rewind: true,
    }),
  ).rejects.toThrow()
})

async function befriend({ db, login, id }: Pick<Awaited<ReturnType<typeof setup>>, 'db' | 'login' | 'id'>) {
  const guest = db.withIdentity({ ...owner, subject: 'user_guest', sid: 'guest' })
  const { manage, list } = api.friends
  expect(await guest.mutation(api.visits.request, { system: id })).toBeNull()
  const code = required((await login.query(list))?.code)
  expect(await guest.query(api.friends.lookup, { code })).toBe('Pilot')
  expect(await guest.query(api.friends.lookup, { code: 'invalid' })).toBeNull()
  const add = { action: { type: 'add' as const, code } }
  expect(await login.mutation(manage, add)).toBe(false)
  expect(await guest.mutation(manage, add)).toBe(true)
  expect(await guest.mutation(manage, add)).toBe(false)
  const edge = required((await login.query(list))?.people[0])
  expect((await guest.query(list))?.people[0].systems).toEqual([])
  const accept = { action: { type: 'accept' as const, id: edge.id } }
  expect(await guest.mutation(manage, accept)).toBe(false)
  expect(await login.mutation(manage, accept)).toBe(true)
  return { guest, edge }
}
test('Only a current friend can use a personal invitation and removal closes the request', async () => {
  const game = await setup()
  const { login, id } = game
  const { guest, edge } = await befriend(game)
  const { manage, list } = api.friends
  const invite = { action: { type: 'invite' as const, id: edge.id, run } }
  expect(await login.mutation(manage, invite)).toBe(false)
  expect((await guest.query(list))?.people[0].systems).toEqual([])
  await login.mutation(api.visits.allow, { run, enabled: true })
  expect(await login.mutation(manage, invite)).toBe(true)
  const invited = async () => (await guest.query(list))?.people[0].systems[0]?.invited
  expect(await invited()).toBeGreaterThan(Date.now())
  const ticket = required((await guest.mutation(api.visits.request, { system: id }))?.ticket)
  expect(await invited()).toBeUndefined()
  expect((await login.query(api.visits.inbox, { run }))[0].invited).toBe(true)
  expect(await guest.mutation(manage, { action: { type: 'remove', id: edge.id } })).toBe(true)
  expect(await guest.query(api.visits.decision, { ticket })).toBe('closed')
  expect(await login.query(api.visits.inbox, { run })).toEqual([])
  expect(await guest.mutation(api.visits.request, { system: id })).toBeNull()
})
test('Expired requests are hidden before daily cleanup, which preserves accepted friends', async () => {
  const game = await setup()
  const { login, db, id } = game
  const { guest, edge } = await befriend(game)
  await login.mutation(api.visits.allow, { run, enabled: true })
  const ticket = required((await guest.mutation(api.visits.request, { system: id }))?.ticket)
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 86400000)
  try {
    expect(await guest.query(api.visits.decision, { ticket })).toBe('closed')
    await db.mutation(internal.friends.cleanup, {})
    expect(await db.run((ctx) => ctx.db.get(ticket))).toBeNull()
    expect((await login.query(api.friends.list))?.people).toHaveLength(1)
    await db.run((ctx) => ctx.db.patch(edge.id, { accepted: false }))
    expect((await login.query(api.friends.list))?.people).toHaveLength(0)
    await db.mutation(internal.friends.cleanup, {})
    expect(await db.run((ctx) => ctx.db.get(edge.id))).toBeNull()
  } finally {
    clock.mockRestore()
  }
})

test('Flight invitations can be withdrawn or declined without removing a friend or granting a stale Join', async () => {
  const game = await setup()
  const { login, id, db } = game
  const { guest, edge } = await befriend(game)
  const invite = { action: { type: 'invite' as const, id: edge.id, run } }
  const { manage, list } = api.friends
  const { request, allow } = api.visits
  await login.mutation(allow, { run, enabled: true })
  await login.mutation(manage, invite)
  const sent = async () => required((await login.query(list))?.people[0].sentInvite?.expires)
  const first = await sent()
  const withdraw = { action: { type: 'withdraw' as const, id: edge.id, expires: first } }
  expect(await guest.mutation(manage, withdraw)).toBe(false)
  expect(await login.mutation(manage, withdraw)).toBe(true)
  expect(await guest.mutation(request, { system: id, travel: true })).toBeNull()
  await login.mutation(manage, invite)
  const expires = await sent()
  expect(await guest.mutation(manage, { action: { type: 'decline', id: edge.id, expires } })).toBe(true)
  expect((await login.query(list))?.people[0].sentInvite).toBeUndefined()
  await login.mutation(manage, invite)
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 601000)
  try {
    await db.mutation(internal.friends.cleanup, {})
    const row = await db.run((ctx) => ctx.db.get(edge.id))
    expect(row?.accepted).toBe(true)
    expect(row?.toInvite).toBeUndefined()
    expect(await login.mutation(manage, invite)).toBe(false)
  } finally {
    clock.mockRestore()
  }
})
test('Only the guest can cancel an outgoing request, fencing a pending approval', async () => {
  const game = await setup()
  const { login, id } = game
  const { guest, edge } = await befriend(game)
  const { request, answer, allow, inbox } = api.visits
  await login.mutation(allow, { run, enabled: true })
  const ticket = required((await guest.mutation(request, { system: id }))?.ticket)
  const status = async () => (await guest.query(api.friends.list))?.people[0].systems[0].request?.state
  expect(await status()).toBe('waiting')
  const approval = { run, ticket, attempt: 'first', accept: true }
  expect(await login.mutation(answer, approval)).toBe(true)
  expect(await status()).toBe('joining')
  const cancel = { action: { type: 'cancelVisit' as const, id: edge.id, ticket } }
  expect(await login.mutation(api.friends.manage, cancel)).toBe(false)
  expect(await guest.mutation(api.friends.manage, cancel)).toBe(true)
  expect(await status()).toBeUndefined()
  expect(await login.query(inbox, { run })).toEqual([])
  expect(await login.mutation(answer, approval)).toBe(false)
  const second = required((await guest.mutation(request, { system: id }))?.ticket)
  await login.mutation(answer, { run, ticket: second, accept: false })
  expect(await status()).toBe('declined')
  expect(await login.mutation(answer, { ...approval, ticket: second })).toBe(false)
  expect(await guest.mutation(request, { system: id, travel: true })).toBeNull()
})

test('A direct invitation can answer an outstanding request without creating a second seat', async () => {
  const game = await setup()
  const { login, id } = game
  const { guest, edge } = await befriend(game)
  const { request, allow, inbox } = api.visits
  await login.mutation(allow, { run, enabled: true })
  const original = required(await guest.mutation(request, { system: id }))
  await login.mutation(api.friends.manage, { action: { type: 'invite', id: edge.id, run } })
  expect(await guest.mutation(request, { system: id, travel: true })).toEqual(original)
  const pending = await login.query(inbox, { run })
  expect(pending).toHaveLength(1)
  expect(pending[0].invited).toBe(true)
  expect((await login.query(api.friends.list))?.people[0].sentInvite).toBeUndefined()
})

test('DM delivery is private, rate limited, retry safe and tied to one friendship', async () => {
  const game = await setup()
  const { login, db } = game
  const { guest, edge } = await befriend(game)
  const { channels, send, history, mark } = api.chat
  const id = edge.id
  const msg = { id, nonce: '1', text: '  <b>Ready?</b>  ' }
  expect(await db.query(channels, {})).toEqual([])
  expect(await db.query(history, { id })).toBeNull()
  expect(await db.mutation(send, msg)).toBeTruthy()
  for (const text of [' ', 'x'.repeat(501), 'a\u202eb'])
    expect(await login.mutation(send, { ...msg, text })).toBeTruthy()
  expect(await login.mutation(send, msg)).toBeNull()
  expect(await login.mutation(send, msg)).toBeNull()
  expect(await login.mutation(send, { ...msg, text: 'changed' })).toBeTruthy()
  const messages = required(await guest.query(history, { id })).messages
  expect(messages).toMatchObject([{ body: '<b>Ready?</b>', mine: false }])
  expect((await guest.query(channels, {}))[0].unread).toBe(true)
  await guest.mutation(mark, { id, seen: messages[0].at })
  await guest.mutation(mark, { id, muted: true })
  expect((await guest.query(channels, {}))[0]).toMatchObject({ unread: false, muted: true })
  for (let i = 2; i < 7; i++) expect(await login.mutation(send, { ...msg, nonce: String(i) })).toBeNull()
  expect(await login.mutation(send, { ...msg, nonce: '7' })).toMatch(/quickly/)
  await login.mutation(api.friends.manage, { action: { type: 'remove', id } })
  expect(await guest.query(history, { id })).toBeNull()
  expect(await login.query(channels, {})).toEqual([])
  expect(await guest.mutation(send, msg)).toBeTruthy()
  const renewed = await befriend(game)
  expect((await login.query(history, { id: renewed.edge.id }))?.messages).toEqual([])
})

test('system chat follows connected sessions and rejects out-of-order presence updates', async () => {
  const game = await setup(true)
  const { login, db, id } = game
  const { guest } = await befriend(game)
  const { channels, send, history } = api.chat
  const credentials = { id, secret, writer: 'server' }
  const { generation } = await login.mutation(api.rooms.acquire, { ...credentials, run })
  const auth = { ...credentials, generation }
  const ownerId = required(await login.query(api.players.current)).id
  const guestId = required(await guest.query(api.players.current)).id
  const presence = (sequence: number, ...sessions: string[]) =>
    db.mutation(api.rooms.renew, {
      ...auth,
      crew: {
        sequence,
        members: sessions.map((session) => ({ session, pilot: session === 'one' ? ownerId : guestId })),
      },
    })
  expect(await login.query(history, { id })).toBeNull()
  await presence(1, 'one')
  expect((await login.query(channels, { system: id }))[0]).toMatchObject({ id, system: true, name: 'Sky' })
  const msg = { id, text: 'Ready', nonce: 'flight' }
  expect(await login.mutation(send, msg)).toBeNull()
  expect(await db.withIdentity({ ...owner, sid: 'other' }).query(history, { id })).toBeNull()
  expect(await guest.mutation(send, msg)).toBeTruthy()
  await presence(2, 'one', 'guest')
  expect((await guest.query(history, { id }))?.messages).toMatchObject([{ body: 'Ready' }])
  await presence(4, 'one')
  await presence(3, 'one', 'guest')
  expect(await guest.query(history, { id })).toBeNull()
  await presence(5, 'one', 'guest')
  const edge = required((await login.query(api.friends.list))?.people[0])
  await login.mutation(api.friends.manage, { action: { type: 'remove', id: edge.id } })
  expect(await guest.query(history, { id })).toBeNull()
  expect(await presence(6, 'one', 'guest')).toEqual({ current: true, removed: ['guest'] })
  await db.mutation(api.rooms.renew, { ...auth, release: true })
  expect(await login.query(history, { id })).toBeNull()
})

test('chat pages backwards and expires after 30 days even before cleanup', async () => {
  const game = await setup()
  const { login, db } = game
  const { edge } = await befriend(game)
  const id = edge.id
  const clock = vi.spyOn(Date, 'now')
  const start = Date.now()
  try {
    for (let i = 0; i < 33; i++) {
      clock.mockReturnValue(start + i * 6000)
      expect(await login.mutation(api.chat.send, { id, nonce: String(i), text: String(i) })).toBeNull()
    }
    const page = required(await login.query(api.chat.history, { id }))
    expect(page.more).toBe(true)
    expect(page.messages).toHaveLength(30)
    const earlier = required(await login.query(api.chat.history, { id, before: page.messages[0].at }))
    expect(earlier.messages.map((m) => m.body)).toEqual(['0', '1', '2'])
    clock.mockReturnValue(start + 30 * 86400000 + 32000)
    expect((await login.query(api.chat.history, { id }))?.messages).toHaveLength(27)
    await db.mutation(internal.chat.cleanup, {})
    expect(await db.run(async (ctx) => (await ctx.db.query('chatMessages').collect()).length)).toBe(27)
  } finally {
    clock.mockRestore()
  }
})

test('developer access is opt-in per pilot and per Sandbox, independent of administrator access', async () => {
  const { db, login, id } = await setup()
  const { create, list, open } = api.systems
  const args = {
    name: 'Test range',
    mode: 'sandbox' as const,
    primaryColor: 'blue' as const,
    developerMode: true,
  }
  expect(await login.mutation(create, args)).toBe(false)
  const pilot = required(await login.query(api.players.current))
  await db.run((ctx) => ctx.db.patch(pilot.id, { isDeveloper: true }))
  expect((await login.query(list))?.isDeveloper).toBe(true)
  expect(await login.mutation(create, { ...args, mode: 'career' })).toBe(false)
  expect(await login.mutation(create, args)).toBe(true)
  const lab = required((await login.query(list))?.systems[0])
  expect(lab.developerMode).toBe(true)
  expect(await login.mutation(open, { id: lab.id, run: 'lab' })).toMatchObject({
    developerMode: true,
    isDeveloper: true,
  })
  await login.mutation(api.systems.select, { id })
  expect(await login.mutation(open, { id, run: 'regular' })).not.toHaveProperty('developerMode')
  await login.mutation(api.systems.select, { id: lab.id })
  await db.run((ctx) => ctx.db.patch(pilot.id, { isDeveloper: false }))
  expect(await login.mutation(open, { id: lab.id, run: 'revoked' })).toBeNull()
})
