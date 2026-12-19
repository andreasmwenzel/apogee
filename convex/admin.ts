import { actionGeneric, internalMutationGeneric, makeFunctionReference, queryGeneric } from 'convex/server'
import type { GenericId } from 'convex/values'
import { v } from 'convex/values'
import { ownedCount } from './systems'
import { sendInvitation } from './workos'
import { isAdmin } from '../src/hosted/access'
import { admitted, invitationFor, type Reader, type Writer } from './players'

export const users = queryGeneric({
  args: {},
  handler: async (ctx: Reader) => {
    const admin = await admitted(ctx)
    if (!isAdmin(admin)) return null
    const players = await ctx.db.query('players').collect()
    const invites = await ctx.db.query('invitations').order('desc').collect()
    return {
      configured: !!process.env.WORKOS_API_KEY,
      users: await Promise.all(
        players.map(async (pilot) => ({
          id: pilot._id,
          displayName: pilot.displayName,
          role: pilot.role,
          email: pilot.email,
          systems: await ownedCount(ctx, pilot),
        })),
      ),
      invitations: invites.map(({ email, expires, workosId }) => ({ email, expires, sent: !!workosId })),
    }
  },
})

type Reservation = { id: GenericId<'invitations'> } | 'denied' | 'member' | 'pending'

// Reserve before contacting WorkOS so concurrent submissions send only one email.
// An interrupted action can be retried after the short reservation expires.
export const reserve = internalMutationGeneric({
  args: { email: v.string() },
  handler: async (ctx: Writer, { email }): Promise<Reservation> => {
    if (!isAdmin(await admitted(ctx))) return 'denied'
    if (
      await ctx.db
        .query('players')
        .withIndex('by_email', (q) => q.eq('email', email))
        .first()
    )
      return 'member'
    const existing = await invitationFor(ctx, email)
    if (existing && existing.expires > Date.now()) return 'pending'
    if (existing) await ctx.db.delete(existing._id)
    const id = await ctx.db.insert('invitations', { email, expires: Date.now() + 60_000 })
    return { id }
  },
})

export const finish = internalMutationGeneric({
  args: { id: v.id('invitations'), workosId: v.optional(v.string()), expires: v.optional(v.number()) },
  handler: async (ctx: Writer, { id, workosId, expires }) => {
    if (!(await ctx.db.get(id))) return false
    if (workosId && expires) {
      await ctx.db.patch(id, { workosId, expires })
      return true
    }
    await ctx.db.delete(id)
    return false
  },
})

export const invite = actionGeneric({
  args: { email: v.string() },
  handler: async (ctx, args): Promise<'sent' | 'invalid' | 'failed' | 'member' | 'denied' | 'pending'> => {
    const email = args.email.trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid'
    const key = process.env.WORKOS_API_KEY
    if (!key) return 'failed'
    const result = await ctx.runMutation(
      makeFunctionReference<'mutation', { email: string }, Reservation>('admin:reserve'),
      { email },
    )
    if (typeof result === 'string') return result
    const done = makeFunctionReference<
      'mutation',
      { id: GenericId<'invitations'>; workosId?: string; expires?: number },
      boolean
    >('admin:finish')
    const sent = await sendInvitation(key, email).catch(() => undefined)
    return (await ctx.runMutation(done, { id: result.id, ...sent })) ? 'sent' : 'failed'
  },
})
