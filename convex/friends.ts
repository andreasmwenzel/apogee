import { internalMutationGeneric, mutationGeneric, queryGeneric } from 'convex/server'
import { v, type GenericId } from 'convex/values'
import { admitted, type Reader, type Writer } from './players'

type Player = GenericId<'players'>
const pair = (a: Player, b: Player) => [a, b].sort().join(':')
export const connection = (ctx: Reader, a: Player, b: Player) =>
  ctx.db
    .query('friends')
    .withIndex('by_pair', (q) => q.eq('pair', pair(a, b)))
    .unique()

export async function friends(ctx: Reader, a: Player, b: Player) {
  return !!(await connection(ctx, a, b))?.accepted
}
const month = 30 * 86400000
export const tenMinutes = 600000
export function validInvite(
  invite: { system: string; expires: number } | undefined,
  system: { _id: string; openedAt?: number },
) {
  return (
    invite?.system === system._id &&
    invite.expires > Date.now() &&
    invite.expires - tenMinutes >= (system.openedAt ?? 0)
  )
}
async function find(ctx: Reader, value: string) {
  const code = value.toUpperCase().replace(/[\s-]/g, '')
  if (!/^[A-F0-9]{12}$/.test(code)) return null
  return ctx.db
    .query('players')
    .withIndex('by_code', (q) => q.eq('friendCode', code))
    .unique()
}
export const lookup = queryGeneric({
  args: { code: v.string() },
  handler: async (ctx: Reader, { code }) => {
    const me = await admitted(ctx)
    if (!me || !process.env.APOGEE_ROOM_KEY) return null
    const other = await find(ctx, code)
    return other && other._id !== me._id ? other.displayName : null
  },
})
export const cleanup = internalMutationGeneric({
  args: {},
  handler: async (ctx: Writer) => {
    const expired = await ctx.db
      .query('friends')
      .withIndex('by_status', (q) => q.eq('accepted', false).lt('_creationTime', Date.now() - month))
      .take(1000)
    const tickets = await ctx.db
      .query('visits')
      .withIndex('by_expiry', (q) => q.lte('expires', Date.now()))
      .take(1000)
    for (const row of [...expired, ...tickets]) await ctx.db.delete(row._id)
  },
})
export const list = queryGeneric({
  args: {},
  handler: async (ctx: Reader) => {
    const me = await admitted(ctx)
    if (!me || !process.env.APOGEE_ROOM_KEY) return null
    const outgoing = await ctx.db
      .query('friends')
      .withIndex('by_from', (q) => q.eq('from', me._id))
      .collect()
    const incoming = await ctx.db
      .query('friends')
      .withIndex('by_to', (q) => q.eq('to', me._id))
      .collect()
    const people = []
    for (const edge of [...incoming, ...outgoing]) {
      if (!edge.accepted && edge._creationTime + month <= Date.now()) continue
      const sent = edge.from === me._id
      const other = await ctx.db.get(sent ? edge.to : edge.from)
      if (!other) continue
      const invitation = sent ? edge.toInvite : edge.fromInvite
      const systems = []
      if (edge.accepted) {
        const worlds = await ctx.db
          .query('systems')
          .withIndex('by_owner', (q) => q.eq('owner', other._id))
          .collect()
        for (const s of worlds) {
          const active = other.playing?.system === s._id && (other.playing.activeUntil ?? 0) > Date.now()
          if (!s.shared && !(active && s.allowRequests)) continue
          systems.push({
            id: s._id,
            name: s.name,
            until: s.shared ? undefined : other.playing?.activeUntil,
            shared: !!s.shared,
            invited: validInvite(invitation, s) ? invitation?.expires : undefined,
          })
        }
      }
      people.push({
        id: edge._id,
        name: other.displayName,
        expires: edge._creationTime + month,
        accepted: edge.accepted,
        sent,
        systems,
      })
    }
    return { code: me.friendCode, people }
  },
})

export const manage = mutationGeneric({
  args: {
    action: v.union(
      v.object({ type: v.literal('add'), code: v.string() }),
      v.object({ type: v.union(v.literal('accept'), v.literal('remove')), id: v.id('friends') }),
      v.object({ type: v.literal('invite'), id: v.id('friends'), run: v.string() }),
    ),
  },
  handler: async (ctx: Writer, { action: a }) => {
    const me = await admitted(ctx)
    if (!me || !process.env.APOGEE_ROOM_KEY) throw Error('Unavailable')
    if (a.type === 'add') {
      const other = await find(ctx, a.code)
      if (!other || other._id === me._id) return false
      const old = await connection(ctx, me._id, other._id)
      if (old) {
        if (old.accepted || old._creationTime + month > Date.now()) return false
        await ctx.db.delete(old._id)
      }
      await ctx.db.insert('friends', {
        pair: pair(me._id, other._id),
        from: me._id,
        to: other._id,
        accepted: false,
      })
      return true
    }
    const edge = await ctx.db.get(a.id)
    if (!edge || (edge.from !== me._id && edge.to !== me._id)) return false
    if (a.type === 'remove') {
      await ctx.db.delete(edge._id)
      return true
    }
    if (a.type === 'accept') {
      if (edge.to !== me._id || edge.accepted || edge._creationTime + month <= Date.now()) return false
      await ctx.db.patch(edge._id, { accepted: true })
      return true
    }
    if (
      a.type !== 'invite' ||
      !edge.accepted ||
      me.playing?.run !== a.run ||
      me.playing.session !== (await ctx.auth.getUserIdentity())?.sid
    )
      return false
    const system = await ctx.db.get(me.playing.system)
    if (!system || system.owner !== me._id || (!system.shared && !system.allowRequests)) return false
    const invitation = { system: system._id, expires: Date.now() + tenMinutes }
    await ctx.db.patch(edge._id, edge.from === me._id ? { fromInvite: invitation } : { toInvite: invitation })
    return true
  },
})
