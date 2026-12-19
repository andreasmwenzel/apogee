import {
  actionGeneric,
  internalMutationGeneric,
  internalQueryGeneric,
  makeFunctionReference,
  mutationGeneric,
  queryGeneric,
  type Auth,
  type DataModelFromSchemaDefinition,
  type GenericQueryCtx,
  type GenericMutationCtx,
} from 'convex/server'
import { v } from 'convex/values'
import { acceptedBy, verifiedUser } from './workos'
import { theme, type default as schema } from './schema'

type Model = DataModelFromSchemaDefinition<typeof schema>
export type Player = Model['players']['document']
export type Reader = GenericQueryCtx<Model>
export type Writer = GenericMutationCtx<Model>

function configuredRole(id: string) {
  if (!id.startsWith('user_')) return
  if (id === process.env.APOGEE_OWNER_ID) return 'admin'
  if (process.env.APOGEE_GUEST_IDS?.split(',').some((v) => v.trim() === id)) return 'player'
}
async function authenticated(auth: Auth) {
  const identity = await auth.getUserIdentity()
  if (!identity || !identity.subject.startsWith('user_')) return null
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
  const login = await authenticated(ctx.auth)
  if (!login) return null
  const revoked = await ctx.db
    .query('revokedSessions')
    .withIndex('by_session', (q) => q.eq('sessionId', login.sessionId))
    .first()
  if (revoked) return null
  const row = await player(ctx, login.id)
  return configuredRole(login.id) || row?.invitationId ? row : null
}

export const signOut = mutationGeneric({
  args: {},
  handler: async (ctx: Writer) => {
    const login = await authenticated(ctx.auth)
    if (login && (await admitted(ctx))) {
      await ctx.db.insert('revokedSessions', { sessionId: login.sessionId })
    }
  },
})

function profile(row: Player) {
  return {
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

export function invitationFor(ctx: Reader, email: string) {
  return ctx.db
    .query('invitations')
    .withIndex('by_email', (q) => q.eq('email', email))
    .unique()
}

export const pending = internalQueryGeneric({
  args: { email: v.string() },
  handler: async (ctx: Reader, { email }) => {
    const invite = await invitationFor(ctx, email)
    return invite && invite.expires > Date.now() ? (invite.workosId ?? null) : null
  },
})

async function newFriendCode(ctx: Reader) {
  const friendCode = crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()
  if (
    await ctx.db
      .query('players')
      .withIndex('by_code', (q) => q.eq('friendCode', friendCode))
      .first()
  )
    throw Error('Try again')
  return friendCode
}

// Bind an accepted invitation to one verified WorkOS account in the same
// transaction as account creation. Later logins use the stable account ID.
export const provision = internalMutationGeneric({
  args: {
    workosId: v.string(),
    verified: v.boolean(),
    email: v.optional(v.string()),
    invitationId: v.optional(v.string()),
  },
  handler: async (ctx: Writer, { workosId, verified, email, invitationId }) => {
    if (!verified) return null
    const existing = await player(ctx, workosId)
    const access = configuredRole(workosId)
    let accepted = existing?.invitationId
    if (!access && !accepted) {
      if (!email || !invitationId) return null
      const invite = await invitationFor(ctx, email)
      if (!invite || invite.workosId !== invitationId || invite.expires <= Date.now()) return null
      await ctx.db.delete(invite._id)
      accepted = invitationId
    }
    if (existing) {
      const changes: Partial<Player> = {}
      if (email && email !== existing.email) changes.email = email
      if (accepted && !existing.invitationId) {
        changes.invitationId = accepted
        changes.role = 'player'
      }
      if (!existing.friendCode && process.env.APOGEE_ROOM_KEY) changes.friendCode = await newFriendCode(ctx)
      if (Object.keys(changes).length) await ctx.db.patch(existing._id, changes)
      return profile({ ...existing, ...changes })
    }
    const fields = {
      workosId,
      friendCode: await newFriendCode(ctx),
      email,
      invitationId: accepted,
      systemCount: 0,
      displayName: 'Pilot',
      role: access ?? 'player',
    } as const
    const id = await ctx.db.insert('players', fields)
    return { id, role: fields.role, displayName: fields.displayName, theme: 'cobalt' as const }
  },
})

export const signIn = actionGeneric({
  args: {},
  handler: async (ctx) => {
    const login = await authenticated(ctx.auth)
    if (!login) return null
    const { id } = login
    const apiKey = process.env.WORKOS_API_KEY
    if (!apiKey) return null
    const user = await verifiedUser(apiKey, id)
    if (!user) return null
    let invitationId: string | undefined
    if (!configuredRole(id) && user.email) {
      const pendingId = await ctx.runQuery(
        makeFunctionReference<'query', { email: string }, string | null>('players:pending'),
        { email: user.email },
      )
      if (pendingId && (await acceptedBy(apiKey, pendingId, user.email, id))) invitationId = pendingId
    }
    return ctx.runMutation(
      makeFunctionReference<
        'mutation',
        { workosId: string; verified: boolean; email?: string; invitationId?: string },
        ReturnType<typeof profile> | null
      >('players:provision'),
      { ...user, invitationId },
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
