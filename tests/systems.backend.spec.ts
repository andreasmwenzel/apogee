import { beforeEach, expect, test, vi } from 'vitest'
import { defineTestApp } from 'convex-test'
import schema from '../convex/schema.ts'
import * as players from '../convex/players.ts'
import * as systems from '../convex/systems.ts'

const { api, internal, createTest } = defineTestApp({ schema }).defineModules({ players, systems })
const owner = { subject: 'user_jo', client_id: 'client_test', sid: 'session' }
beforeEach(() => {
  vi.stubEnv('APOGEE_OWNER_ID', owner.subject)
  vi.stubEnv('WORKOS_CLIENT_ID', owner.client_id)
})

test('WorkOS must verify the admitted identity before creating a single pilot', async () => {
  const db = createTest()
  const jo = db.withIdentity(owner)
  vi.stubEnv('WORKOS_API_KEY', 'synthetic')
  const verify = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: owner.subject, email_verified: false }))
    .mockResolvedValueOnce(Response.json({ id: 'user_other', email_verified: true }))
    .mockImplementation(async () => Response.json({ id: owner.subject, email_verified: true }))
  vi.stubGlobal('fetch', verify)
  expect(await db.action(api.players.signIn)).toBeNull()
  expect(await jo.action(api.players.signIn)).toBeNull()
  expect(await jo.action(api.players.signIn)).toBeNull()
  expect(await jo.query(api.players.current)).toBeNull()
  const first = await jo.action(api.players.signIn)
  expect(first?.role).toBe('admin')
  await jo.mutation(api.players.rename, { displayName: ' Jo ' })
  expect(await jo.action(api.players.signIn)).toEqual({ ...first, displayName: 'Jo' })
  expect(verify).toHaveBeenCalledTimes(4)
})

test('selection keeps both clocks intact and never crosses a player boundary', async () => {
  const db = createTest()
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  const jo = db.withIdentity(owner)
  const hidden = await db.run(async (ctx) => {
    const pilot = await ctx.db.insert('players', { workosId: 'user_kit', displayName: 'Kit', role: 'player' })
    return ctx.db.insert('systems', {
      owner: pilot,
      name: 'Hidden',
      mode: 'career',
      revision: 0,
      systemTime: 21,
    })
  })
  expect(await jo.mutation(api.systems.create, { name: '  ', mode: 'career', primaryColor: 'red' })).toBe(
    false,
  )
  expect(await jo.mutation(api.systems.create, { name: ' Ares ', mode: 'career', primaryColor: 'red' })).toBe(
    true,
  )
  const first = (await jo.query(api.systems.list))?.systems[0]
  expect(first).toMatchObject({ name: 'Ares', selected: true })
  if (!first) throw Error('Missing system')
  expect(
    await jo.mutation(api.systems.create, { name: 'Selene', mode: 'sandbox', primaryColor: 'green' }),
  ).toBe(true)
  expect(await jo.mutation(api.systems.select, { id: first.id })).toBe(true)
  for (const id of ['invalid', hidden]) expect(await jo.mutation(api.systems.select, { id })).toBe(false)
  const list = await jo.query(api.systems.list)
  expect(list?.systems).toHaveLength(2)
  expect(list?.systems).toContainEqual(first)
  const other = db.withIdentity({ ...owner, subject: 'user_kit' })
  expect(await other.query(api.systems.list)).toBeNull()
  expect(await other.mutation(api.systems.select, { id: first.id })).toBe(false)
  expect(
    await other.mutation(api.systems.create, { name: 'Attempt', mode: 'sandbox', primaryColor: 'green' }),
  ).toBe(false)
})

test('logout invalidates only the caller’s session, including its existing access token', async () => {
  const db = createTest()
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  const laptop = db.withIdentity(owner)
  const phone = db.withIdentity({ ...owner, sid: 'phone' })
  await laptop.mutation(api.players.signOut)
  await laptop.mutation(api.players.signOut)
  expect(await laptop.query(api.players.current)).toBeNull()
  expect(await laptop.query(api.systems.list)).toBeNull()
  expect(await laptop.mutation(api.players.rename, { displayName: 'Denied' })).toBeNull()
  expect(await phone.query(api.players.current)).toMatchObject({ displayName: 'Pilot' })
})

test('a system opens at creation time and restores its own confirmed clock and mode', async ({
  onTestFinished,
}) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const created = Date.UTC(2026, 10, 1, 6)
  vi.setSystemTime(created)
  const db = createTest()
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  const jo = db.withIdentity(owner)
  const phone = db.withIdentity({ ...owner, sid: 'phone' })
  const other = db.withIdentity({ ...owner, subject: 'user_kit' })
  await jo.mutation(api.systems.create, { name: 'A', mode: 'career', primaryColor: 'red' })
  const a = (await jo.query(api.systems.list))?.systems[0]
  if (!a) throw Error('Missing Career system')
  expect(a.systemTime).toBe(created / 1000)
  const open = { id: a.id, run: 'first' }
  expect(await other.mutation(api.systems.open, open)).toBeNull()
  expect(await jo.mutation(api.systems.open, open)).toMatchObject({
    mode: 'career',
    systemTime: created / 1000,
  })
  const change = {
    run: open.run,
    sequence: 2,
    systemTime: a.systemTime + 42,
  } as const
  for (const denied of [other, phone])
    expect(await denied.mutation(api.systems.checkpoint, change)).toBe(false)
  expect(await jo.mutation(api.systems.checkpoint, change)).toBe(true)
  for (const invalid of [
    { sequence: 1 },
    { sequence: 2 },
    { sequence: 3, systemTime: NaN },
    { sequence: 3, systemTime: a.systemTime },
  ])
    expect(await jo.mutation(api.systems.checkpoint, { ...change, ...invalid })).toBe(false)
  vi.setSystemTime(created + 86400000)
  await phone.mutation(api.systems.create, { name: 'B', mode: 'sandbox', primaryColor: 'green' })
  const b = (await phone.query(api.systems.list))?.systems[0]
  if (!b) throw Error('Missing Sandbox system')
  expect(await jo.mutation(api.systems.open, open)).toBeNull()
  expect(await phone.mutation(api.systems.open, { id: b.id, run: 'second' })).toMatchObject({
    mode: 'sandbox',
    systemTime: created / 1000 + 86400,
  })
  expect(await jo.mutation(api.systems.checkpoint, { ...change, sequence: 3 })).toBe(false)
  await phone.mutation(api.systems.select, { id: a.id })
  expect(await phone.mutation(api.systems.open, { id: a.id, run: 'third' })).toMatchObject({
    mode: 'career',
    systemTime: change.systemTime,
  })
  expect((await jo.query(api.systems.list))?.systems[0].systemTime).toBe(b.systemTime)
})

test('a handoff replaces only the confirmed run and starts at its latest saved time', async ({
  onTestFinished,
}) => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const db = createTest()
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  const laptop = db.withIdentity(owner)
  const phone = db.withIdentity({ ...owner, sid: 'phone' })
  await laptop.mutation(api.systems.create, { name: 'A', mode: 'career', primaryColor: 'red' })
  const system = (await laptop.query(api.systems.list))?.systems[0]
  if (!system) throw Error('Missing system')
  const { id, systemTime } = system
  await laptop.mutation(api.systems.open, { id, run: 'first' })
  const request = { id, run: 'second' }
  expect(await phone.mutation(api.systems.open, request)).toMatchObject({ transfer: 'first' })
  const save = { sequence: 1, run: 'first', systemTime: systemTime + 5 }
  expect(await laptop.mutation(api.systems.checkpoint, save)).toBe(true)
  // Reloading on the original device invalidates the outstanding confirmation.
  expect(await laptop.mutation(api.systems.open, { id, run: 'reload' })).toMatchObject({ id })
  expect(await phone.mutation(api.systems.open, { ...request, transfer: 'first' })).toMatchObject({
    transfer: 'reload',
  })
  const later = { ...save, run: 'reload', systemTime: systemTime + 15 }
  expect(await laptop.mutation(api.systems.checkpoint, later)).toBe(true)
  expect(await phone.mutation(api.systems.open, { ...request, transfer: 'reload' })).toMatchObject({
    id,
    systemTime: later.systemTime,
  })
  expect(await laptop.mutation(api.systems.checkpoint, { ...later, sequence: 2, leaving: true })).toBe(false)
  expect(await phone.mutation(api.systems.checkpoint, { ...later, run: 'second', leaving: true })).toBe(true)
  expect(await laptop.mutation(api.systems.open, { id, run: 'back' })).toMatchObject({ id })
  vi.advanceTimersByTime(25_000)
  expect(await laptop.mutation(api.systems.checkpoint, { ...later, run: 'back' })).toBe(true)
  vi.advanceTimersByTime(10_000)
  expect(await phone.mutation(api.systems.open, request)).toMatchObject({ transfer: 'back' })
  vi.advanceTimersByTime(21_000)
  expect(await phone.mutation(api.systems.open, request)).toMatchObject({ id })
})

test('theme follows the pilot and leaves system colors alone', async () => {
  const db = createTest()
  await db.mutation(internal.players.migrateOwner, { workosId: owner.subject, verified: true })
  const jo = db.withIdentity(owner)
  const phone = db.withIdentity({ ...owner, sid: 'phone' })
  expect((await jo.query(api.players.current))?.theme).toBe('cobalt')
  await jo.mutation(api.systems.create, { name: 'Kepler', mode: 'career', primaryColor: 'red' })
  const system = (await phone.query(api.systems.list))?.systems[0]
  if (!system) throw Error('Missing system')
  expect(await db.mutation(api.players.setTheme, { theme: 'mint' })).toBe(false)
  expect(await jo.mutation(api.players.setTheme, { theme: 'violet' })).toBe(true)
  expect((await phone.query(api.players.current))?.theme).toBe('violet')
  expect(await phone.mutation(api.systems.open, { id: system.id, run: 'play' })).toMatchObject({
    theme: 'violet',
    primaryColor: 'red',
  })
  expect((await phone.query(api.systems.list))?.systems[0]).toEqual(system)
})
