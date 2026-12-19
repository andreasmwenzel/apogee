import { actionGeneric, internalMutationGeneric, makeFunctionReference, queryGeneric } from 'convex/server'
import type { GenericId } from 'convex/values'
import { v } from 'convex/values'
import { record } from '../src/validation'
import { admitted, invitationFor, type Reader, type Writer } from './players'

export const users = queryGeneric({
  args: {},
  handler: async (ctx: Reader) => {
    const admin = await admitted(ctx)
    if (admin?.role !== 'admin') return null
    const players = await ctx.db.query('players').collect()
    const counts = new Map<string, number>()
    for await (const system of ctx.db.query('systems')) {
      counts.set(system.owner, (counts.get(system.owner) ?? 0) + 1)
    }
    const invites = await ctx.db.query('invitations').order('desc').collect()
    return {
      configured: !!process.env.WORKOS_API_KEY,
      users: players.map(({ _id, displayName, role, email }) => ({
        id: _id,
        displayName,
        role,
        email,
        systems: counts.get(_id) ?? 0,
      })),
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
    if ((await admitted(ctx))?.role !== 'admin') return 'denied'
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
    let sent: { workosId: string; expires: number } | undefined
    try {
      const response = await fetch('https://api.workos.com/user_management/invitations', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, expires_in_days: 7 }),
      })
      if (response.ok) {
        const body: unknown = await response.json()
        if (
          record(body) &&
          typeof body.id === 'string' &&
          body.state === 'pending' &&
          body.email === email &&
          typeof body.expires_at === 'string' &&
          Date.parse(body.expires_at) > Date.now()
        ) {
          sent = { workosId: body.id, expires: Date.parse(body.expires_at) }
        }
      }
    } catch {
      // Never expose provider responses or invitation tokens to the browser.
    }
    return (await ctx.runMutation(done, { id: result.id, ...sent })) ? 'sent' : 'failed'
  },
})
