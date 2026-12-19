import { expect, test, vi } from 'vitest'
import { defineTestApp } from 'convex-test'
import schema from '../convex/schema.ts'
import * as players from '../convex/players.ts'
import * as systems from '../convex/systems.ts'
import * as admin from '../convex/admin.ts'

const { api, internal, createTest } = defineTestApp({ schema }).defineModules({ players, systems, admin })
const owner = { subject: 'user_admin', client_id: 'client_test', sid: 'admin' }
const email = 'kit@example.org'
const sent = {
  id: 'invitation_1',
  email,
  state: 'pending',
  token: 'private',
  expires_at: new Date(Date.now() + 86400000).toISOString(),
}
async function setup() {
  vi.stubEnv('WORKOS_CLIENT_ID', owner.client_id)
  vi.stubEnv('WORKOS_API_KEY', 'test')
  vi.stubEnv('APOGEE_OWNER_ID', owner.subject)
  vi.stubEnv('APOGEE_GUEST_IDS', 'user_guest')
  const db = createTest()
  const jo = db.withIdentity(owner)
  const guest = db.withIdentity({ ...owner, subject: 'user_guest', sid: 'guest' })
  const kit = db.withIdentity({ ...owner, subject: 'user_kit', sid: 'kit' })
  for (const workosId of [owner.subject, 'user_guest']) {
    await db.mutation(internal.players.provision, { workosId, verified: true })
  }
  const fetch = vi.fn(async () => Response.json(sent))
  vi.stubGlobal('fetch', fetch)
  return { db, jo, guest, kit, fetch }
}

test('only a signed-in admin sees users, verified email and ownership counts or sends invitations', async () => {
  const { db, jo, guest, kit, fetch } = await setup()
  await jo.mutation(api.players.rename, { displayName: 'Jo' })
  for (const name of ['One', 'Two']) {
    await jo.mutation(api.systems.create, { name, mode: 'career', primaryColor: 'red' })
  }
  expect((await jo.query(api.admin.users))?.users).toMatchObject([
    { displayName: 'Jo', role: 'admin', systems: 2 },
    { displayName: 'Pilot', role: 'player', systems: 0 },
  ])
  const pilot = await jo.query(api.players.current)
  if (!pilot) throw Error('Missing owner')
  await db.run((ctx) => ctx.db.patch(pilot.id, { systemCount: undefined }))
  expect((await jo.query(api.admin.users))?.users[0].systems).toBe(2)
  await jo.mutation(api.systems.create, { name: 'Three', mode: 'sandbox', primaryColor: 'green' })
  expect((await jo.query(api.admin.users))?.users[0].systems).toBe(3)
  await jo.mutation(api.players.signOut)
  for (const client of [db, guest, kit, jo]) {
    expect(await client.query(api.admin.users)).toBeNull()
    expect(await client.action(api.admin.invite, { email })).toBe('denied')
  }
  expect(fetch).not.toHaveBeenCalled()
})

test('a verified invitee joins once as a player and can return without a manual allowlist change', async () => {
  const { db, jo, kit, fetch } = await setup()
  const invite = () => jo.action(api.admin.invite, { email: ' KIT@example.org ' })
  expect((await Promise.all([invite(), invite()])).sort()).toEqual(['pending', 'sent'])
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(
    'https://api.workos.com/user_management/invitations',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email, expires_in_days: 7 }),
    }),
  )
  const directory = await jo.query(api.admin.users)
  expect(directory?.invitations).toEqual([{ email, sent: true, expires: Date.parse(sent.expires_at) }])
  const user = { id: 'user_kit', email, email_verified: true }
  const accepted = { ...sent, state: 'accepted', accepted_user_id: user.id }
  for (const invalid of [
    sent,
    { ...accepted, accepted_user_id: owner.subject },
    { ...accepted, email: 'other@example.org' },
    { ...accepted, id: 'different' },
  ]) {
    fetch.mockResolvedValueOnce(Response.json(user)).mockResolvedValueOnce(Response.json(invalid))
    expect(await kit.action(api.players.signIn)).toBeNull()
  }
  fetch.mockResolvedValueOnce(Response.json({ ...user, email_verified: false }))
  expect(await kit.action(api.players.signIn)).toBeNull()
  fetch.mockResolvedValueOnce(Response.json({ ...user, email: 'other@example.org' }))
  expect(await kit.action(api.players.signIn)).toBeNull()
  fetch.mockResolvedValueOnce(Response.json(user)).mockResolvedValueOnce(Response.json(accepted))
  const pilot = await kit.action(api.players.signIn)
  expect(pilot?.role).toBe('player')
  expect(await kit.query(api.players.current)).toEqual(pilot)
  expect(pilot).not.toHaveProperty('email')
  expect(await kit.query(api.admin.users)).toBeNull()
  expect((await jo.query(api.admin.users))?.invitations).toEqual([])
  expect((await jo.query(api.admin.users))?.users.at(-1)).toMatchObject({ email, systems: 0 })
  expect(await invite()).toBe('member')
  fetch.mockResolvedValueOnce(Response.json({ ...user, email: 'new@example.org' }))
  expect(await kit.action(api.players.signIn)).toEqual(pilot)
  expect((await jo.query(api.admin.users))?.users.at(-1)?.email).toBe('new@example.org')
  expect(
    await db.mutation(internal.players.provision, {
      workosId: 'user_copy',
      verified: true,
      email,
      invitationId: sent.id,
    }),
  ).toBeNull()
})

test('failed sends release reservations and expired invitations cannot admit users', async () => {
  const { db, jo, fetch } = await setup()
  const invite = () => jo.action(api.admin.invite, { email })
  expect(await jo.action(api.admin.invite, { email: 'bad' })).toBe('invalid')
  fetch.mockRejectedValueOnce(Error('Unavailable')).mockResolvedValueOnce(new Response(null, { status: 429 }))
  expect(await invite()).toBe('failed')
  expect(await invite()).toBe('failed')
  expect(await invite()).toBe('sent')
  const row = await db.run((ctx) => ctx.db.query('invitations').unique())
  if (!row) throw Error('Missing invitation')
  await db.run((ctx) => ctx.db.patch(row._id, { expires: Date.now() - 1 }))
  expect(
    await db.mutation(internal.players.provision, {
      workosId: 'user_late',
      verified: true,
      email,
      invitationId: sent.id,
    }),
  ).toBeNull()
  expect(await invite()).toBe('sent')
  expect(await db.mutation(internal.admin.finish, { id: row._id })).toBe(false)
  vi.stubEnv('WORKOS_API_KEY', '')
  expect((await jo.query(api.admin.users))?.configured).toBe(false)
  expect(await invite()).toBe('failed')
})
