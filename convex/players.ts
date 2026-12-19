import {
  actionGeneric,
  internalMutationGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
  type Auth,
  type DataModelFromSchemaDefinition,
  type GenericQueryCtx,
  type GenericMutationCtx,
} from 'convex/server'
import { v } from 'convex/values'
import { theme, type default as schema } from './schema'

type Model = DataModelFromSchemaDefinition<typeof schema>
export type Reader = GenericQueryCtx<Model>
export type Writer = GenericMutationCtx<Model>

function role(id: string) {
  if (!id.startsWith('user_')) return
  if (id === process.env.APOGEE_OWNER_ID) return 'admin'
  if (process.env.APOGEE_GUEST_IDS?.split(',').some((v) => v.trim() === id)) return 'player'
}
async function approved(auth: Auth) {
  const identity = await auth.getUserIdentity()
  if (!identity || !role(identity.subject)) return null
  const id = identity.subject
  if (identity.client_id !== process.env.WORKOS_CLIENT_ID || typeof identity.sid !== 'string') return null
  if (identity.sub_profile !== undefined && identity.sub_profile !== 'user') return null
  if (identity.sub_type !== undefined) return null
  return { id, sessionId: identity.sid }
}

async function player(ctx: Reader, id: string) {
  return ctx.db
    .query('players')
    .withIndex('by_workos_id', (q) => q.eq('workosId', id))
    .unique()
}

// Depend on this session's revocation record so open queries lose access on logout.
export async function admitted(ctx: Reader) {
  const login = await approved(ctx.auth)
  if (!login) return null
  const revoked = await ctx.db
    .query('revokedSessions')
    .withIndex('by_session', (q) => q.eq('sessionId', login.sessionId))
    .first()
  return revoked ? null : player(ctx, login.id)
}

export const signOut = mutationGeneric({
  args: {},
  handler: async (ctx: Writer) => {
    const login = await approved(ctx.auth)
    if (login && (await admitted(ctx))) {
      await ctx.db.insert('revokedSessions', { sessionId: login.sessionId })
    }
  },
})

function profile(row: Model['players']['document']) {
  return {
    ...(row.isDeveloper && { isDeveloper: true }),
    id: row._id,
    displayName: row.displayName,
    role: row.role,
    theme: row.theme ?? 'cobalt',
  }
}

export const current = queryGeneric({
  args: {},
  handler: async (ctx: Reader) => {
    const row = await admitted(ctx)
    return row ? profile(row) : null
  },
})

// Only the verification action can run this migration. Reading the index and
// inserting in one transaction makes simultaneous first sign-ins converge.
export const migrateOwner = internalMutationGeneric({
  args: { workosId: v.string(), verified: v.boolean() },
  handler: async (ctx: Writer, { workosId, verified }) => {
    const access = role(workosId)
    if (!verified || !access) return null
    const existing = await player(ctx, workosId)
    if (existing?.friendCode || (existing && !process.env.APOGEE_ROOM_KEY)) return profile(existing)
    const friendCode = crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()
    if (
      await ctx.db
        .query('players')
        .withIndex('by_code', (q) => q.eq('friendCode', friendCode))
        .first()
    )
      throw Error('Try again')
    if (existing) {
      await ctx.db.patch(existing._id, { friendCode })
      return profile(existing)
    }
    const fields = { workosId, friendCode, displayName: 'Pilot', role: access } as const
    const id = await ctx.db.insert('players', fields)
    return { id, role: fields.role, displayName: fields.displayName, theme: 'cobalt' as const }
  },
})

export const signIn = actionGeneric({
  args: {},
  handler: async (ctx) => {
    const login = await approved(ctx.auth)
    if (!login) return null
    const { id } = login
    const apiKey = process.env.WORKOS_API_KEY
    if (!apiKey) throw new Error('WorkOS is not configured')
    const response = await fetch('https://api.workos.com/user_management/users/' + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + apiKey },
    })
    if (!response.ok) throw new Error('Unable to verify player')
    const user: unknown = await response.json()
    if (!user || typeof user !== 'object' || !('id' in user) || user.id !== id) return null
    const verified = 'email_verified' in user && user.email_verified === true
    return ctx.runMutation(
      makeFunctionReference<
        'mutation',
        { workosId: string; verified: boolean },
        ReturnType<typeof profile> | null
      >('players:migrateOwner'),
      { workosId: id, verified },
    )
  },
})

export const rename = mutationGeneric({
  args: { displayName: v.string() },
  handler: async (ctx: Writer, { displayName }) => {
    const row = await admitted(ctx)
    if (!row) return null
    const name = displayName.trim()
    if (!name || name.length > 32 || /\p{Cc}/u.test(name)) throw new Error('Invalid display name')
    await ctx.db.patch(row._id, { displayName: name })
    return profile({ ...row, displayName: name })
  },
})

export const setTheme = mutationGeneric({
  args: { theme },
  handler: async (ctx: Writer, { theme }) => {
    const row = await admitted(ctx)
    if (!row) return false
    await ctx.db.patch(row._id, { theme })
    return true
  },
})
