import { connection, validInvite, tenMinutes, latestVisit } from './friends'
import { mutationGeneric, queryGeneric } from 'convex/server'
import { v } from 'convex/values'
import { admitted, type Reader, type Writer } from './players'

async function activePersonal(ctx: Reader, run: string) {
  const player = await admitted(ctx)
  const play = player?.playing
  if (
    !process.env.APOGEE_ROOM_KEY ||
    !play ||
    play.run !== run ||
    play.session !== (await ctx.auth.getUserIdentity())?.sid
  )
    return null
  const system = await ctx.db.get(play.system)
  if (!system || system.shared || system.owner !== player?._id) return null
  return system
}
async function personal(ctx: Reader, run: string) {
  const system = await activePersonal(ctx, run)
  if (!system) throw Error('Inactive run')
  return system
}
type System = Awaited<ReturnType<typeof personal>>
async function pending(ctx: Reader, system: System) {
  const rows = await ctx.db
    .query('visits')
    .withIndex('by_system', (q) => q.eq('system', system._id).eq('accepted', false).gt('expires', Date.now()))
    .collect()
  const valid = []
  for (const row of rows) {
    if (
      !row.declined &&
      row._creationTime >= (system.openedAt ?? 0) &&
      (await ctx.db.get(row.friendship))?.accepted
    )
      valid.push(row)
  }
  return valid
}
export const allow = mutationGeneric({
  args: { run: v.string(), enabled: v.boolean() },
  handler: async (ctx: Writer, { run, enabled }) => {
    const system = await personal(ctx, run)
    if (enabled === !!system.allowRequests) return enabled
    if (!enabled) for (const row of await pending(ctx, system)) await ctx.db.delete(row._id)
    await ctx.db.patch(system._id, { allowRequests: enabled, openedAt: Date.now() })
    return enabled
  },
})
export const inbox = queryGeneric({
  args: { run: v.string() },
  handler: async (ctx: Reader, { run }) => {
    const system = await activePersonal(ctx, run)
    if (!system?.allowRequests) return []
    return (await pending(ctx, system)).map((row) => ({
      id: row._id,
      expires: row.expires,
      name: row.name,
      failed: row.failed,
      attempt: row.attempt,
      invited: row.invited,
    }))
  },
})
export const request = mutationGeneric({
  args: { system: v.string(), travel: v.optional(v.boolean()) },
  handler: async (ctx: Writer, args) => {
    const player = await admitted(ctx)
    const id = ctx.db.normalizeId('systems', args.system)
    const system = id && (await ctx.db.get(id))
    if (!player || !system || !process.env.APOGEE_ROOM_KEY) return null
    const edge = await connection(ctx, system.owner, player._id)
    if (!edge?.accepted) return null
    const sent = edge.from === system.owner
    const invite = sent ? edge.fromInvite : edge.toInvite
    const invited = validInvite(invite, system)
    if (!system.shared) {
      const play = (await ctx.db.get(system.owner))?.playing
      if (!system.allowRequests || play?.system !== system._id || (play.activeUntil ?? 0) < Date.now())
        return null
      const approved = await latestVisit(ctx, player._id, system._id, edge._id)
      if (approved?.accepted && approved._creationTime >= (system.openedAt ?? 0))
        return { ticket: approved._id, shared: false }
      const queue = await pending(ctx, system)
      const existing = queue.find((v) => v.pilot === player._id)
      if (existing) {
        // An invitation can arrive while the guest's own request is pending.
        // Join now uses that invitation once, keeping the original ticket.
        if (args.travel && invited && !existing.attempt) {
          await ctx.db.patch(edge._id, sent ? { fromInvite: undefined } : { toInvite: undefined })
          await ctx.db.patch(existing._id, { invited: true, failed: false, expires: Date.now() + tenMinutes })
        } else if (existing.failed)
          await ctx.db.patch(existing._id, {
            failed: false,
            expires: Date.now() + tenMinutes,
            invited: false,
          })
        return { ticket: existing._id, shared: false }
      }
      if (queue.length >= 8) return null
    }
    // A stale Join button must not silently send a new request.
    if (args.travel && !system.shared && !invited) return null
    if (invited) await ctx.db.patch(edge._id, sent ? { fromInvite: undefined } : { toInvite: undefined })
    const ticket = await ctx.db.insert('visits', {
      system: system._id,
      pilot: player._id,
      friendship: edge._id,
      name: player.displayName,
      expires: Date.now() + (system.shared ? 45000 : tenMinutes),
      accepted: !!system.shared,
      invited,
    })
    return { ticket, shared: !!system.shared }
  },
})
export const answer = mutationGeneric({
  args: { run: v.string(), ticket: v.id('visits'), accept: v.boolean(), attempt: v.optional(v.string()) },
  handler: async (ctx: Writer, { run, ticket, accept, attempt }) => {
    const system = await personal(ctx, run)
    const row = await ctx.db.get(ticket)
    if (
      !system.allowRequests ||
      !row ||
      !(await ctx.db.get(row.friendship))?.accepted ||
      row.system !== system._id ||
      row.declined ||
      row._creationTime < (system.openedAt ?? 0) ||
      row.accepted ||
      row.expires <= Date.now()
    )
      return false
    if (!accept) {
      await ctx.db.patch(ticket, { declined: true, attempt: undefined })
      return true
    }
    if (!system.host) {
      if (!attempt || system.lease) return false
      await ctx.db.patch(ticket, { attempt, failed: false, expires: Date.now() + tenMinutes })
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
    if (
      !row ||
      row.declined ||
      !(await ctx.db.get(row.friendship))?.accepted ||
      row.pilot !== (await admitted(ctx))?._id ||
      row.expires <= Date.now()
    )
      return 'closed'
    return row.accepted ? 'accepted' : row.failed ? 'failed' : row.attempt ? 'joining' : 'pending'
  },
})
// Only the game server may exchange a one-use approval for a seat.
export const destination = mutationGeneric({
  args: { secret: v.string(), ticket: v.string(), inspect: v.optional(v.boolean()) },
  handler: async (ctx: Writer, { secret, ticket, inspect }) => {
    if (!secret || secret !== process.env.APOGEE_ROOM_KEY) throw Error('Unavailable')
    const player = await admitted(ctx)
    const id = ctx.db.normalizeId('visits', ticket)
    const row = id && (await ctx.db.get(id))
    if (!row?.accepted || row.pilot !== player?._id || row.expires <= Date.now()) return null
    const system = await ctx.db.get(row.system)
    if (
      !system ||
      !(await ctx.db.get(row.friendship))?.accepted ||
      (!system.shared && (!system.allowRequests || row._creationTime < (system.openedAt ?? 0)))
    )
      return null
    if (!inspect) await ctx.db.delete(row._id)
    return { id: system._id, shared: !!system.shared }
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
