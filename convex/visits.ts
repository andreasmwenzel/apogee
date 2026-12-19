import { mutationGeneric, queryGeneric } from 'convex/server'
import { v } from 'convex/values'
import { admitted, type Reader, type Writer } from './players'

async function personal(ctx: Reader, run: string) {
  const player = await admitted(ctx)
  const play = player?.playing
  if (
    !process.env.APOGEE_ROOM_KEY ||
    !play ||
    play.run !== run ||
    play.session !== (await ctx.auth.getUserIdentity())?.sid
  )
    throw Error('Inactive run')
  const system = await ctx.db.get(play.system)
  if (!system || system.shared || system.owner !== player?._id) throw Error('Not your Personal system')
  return system
}
type System = Awaited<ReturnType<typeof personal>>
const pending = (ctx: Reader, system: System) =>
  ctx.db
    .query('visits')
    .withIndex('by_system', (q) => q.eq('system', system._id).eq('accepted', false).gt('expires', Date.now()))
    .take(8)

export const allow = mutationGeneric({
  args: { run: v.string(), enabled: v.boolean() },
  handler: async (ctx: Writer, { run, enabled }) => {
    const system = await personal(ctx, run)
    const invite = enabled ? (system.invite ?? crypto.randomUUID()) : undefined
    if (!enabled) for (const row of await pending(ctx, system)) await ctx.db.delete(row._id)
    await ctx.db.patch(system._id, { invite })
    return invite ?? null
  },
})
export const inbox = queryGeneric({
  args: { run: v.string() },
  handler: async (ctx: Reader, { run }) => {
    const system = await personal(ctx, run)
    return (await pending(ctx, system)).map((row) => ({ id: row._id, name: row.name, failed: row.failed }))
  },
})
export const request = mutationGeneric({
  args: { invite: v.string() },
  handler: async (ctx: Writer, { invite }) => {
    const player = await admitted(ctx)
    const system = await ctx.db
      .query('systems')
      .withIndex('by_invite', (q) => q.eq('invite', invite))
      .unique()
    if (!player || !system || system.owner === player._id || !process.env.APOGEE_ROOM_KEY) return null
    if (system.shared) return { shared: true } as const
    const play = (await ctx.db.get(system.owner))?.playing
    if (play?.system !== system._id || (play.activeUntil ?? 0) < Date.now()) return null
    const queue = await pending(ctx, system)
    const existing = queue.find((v) => v.pilot === player._id)
    if (existing) {
      if (existing.failed) await ctx.db.patch(existing._id, { failed: false, expires: Date.now() + 120000 })
      return { ticket: existing._id }
    }
    if (queue.length >= 8) return null
    const ticket = await ctx.db.insert('visits', {
      system: system._id,
      pilot: player._id,
      name: player.displayName,
      expires: Date.now() + 120000,
      accepted: false,
    })
    return { ticket }
  },
})
export const answer = mutationGeneric({
  args: { run: v.string(), ticket: v.id('visits'), accept: v.boolean(), attempt: v.optional(v.string()) },
  handler: async (ctx: Writer, { run, ticket, accept, attempt }) => {
    const system = await personal(ctx, run)
    const row = await ctx.db.get(ticket)
    if (!system.invite || !row || row.system !== system._id || row.accepted || row.expires <= Date.now())
      return false
    if (!accept) {
      await ctx.db.delete(ticket)
      return true
    }
    if (!system.host) {
      if (!attempt || system.lease) return false
      await ctx.db.patch(ticket, { attempt, failed: false, expires: Date.now() + 120000 })
      return true
    }
    if (attempt) return false
    await ctx.db.patch(ticket, { accepted: true, expires: Date.now() + 45000 })
    return true
  },
})
export const decision = queryGeneric({
  args: { ticket: v.id('visits') },
  handler: async (ctx: Reader, { ticket }) => {
    const row = await ctx.db.get(ticket)
    if (!row || row.pilot !== (await admitted(ctx))?._id || row.expires <= Date.now()) return 'closed'
    return row.accepted ? 'accepted' : row.failed ? 'failed' : row.attempt ? 'joining' : 'pending'
  },
})
// Only the game server may exchange a one-use approval for a seat.
export const destination = mutationGeneric({
  args: { secret: v.string(), invite: v.string() },
  handler: async (ctx: Writer, { secret, invite }) => {
    if (!secret || secret !== process.env.APOGEE_ROOM_KEY) throw Error('Unavailable')
    const pilot = await admitted(ctx)
    if (!pilot) return null
    const id = ctx.db.normalizeId('visits', invite)
    if (id) {
      const row = await ctx.db.get(id)
      if (!row?.accepted || row.pilot !== pilot._id || row.expires <= Date.now()) return null
      await ctx.db.delete(id)
      return { id: row.system, shared: false }
    }
    const system = await ctx.db
      .query('systems')
      .withIndex('by_invite', (q) => q.eq('invite', invite))
      .unique()
    return system?.shared && system.owner !== pilot._id ? { id: system._id, shared: true } : null
  },
})

// Resolve a lost acknowledgement and revoke the old attempt in one transaction.
// A delayed server commit can no longer win after we report browser ownership.
export const resolve = mutationGeneric({
  args: {
    run: v.string(),
    ticket: v.optional(v.id('visits')),
    attempt: v.optional(v.string()),
    failed: v.optional(v.boolean()),
  },
  handler: async (ctx: Writer, { run, ticket, attempt, failed }) => {
    const system = await personal(ctx, run)
    if (ticket && attempt && !system.host) {
      const row = await ctx.db.get(ticket)
      if (row?.system === system._id && row.attempt === attempt && !row.accepted)
        await ctx.db.patch(ticket, { attempt: undefined, failed })
    }
    return { server: !!system.host, head: system.head, revision: system.revision }
  },
})
