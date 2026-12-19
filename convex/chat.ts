import { internalMutationGeneric, makeFunctionReference, mutationGeneric, queryGeneric } from 'convex/server'
import { v, type GenericId } from 'convex/values'
import { friends } from './friends'
import { admitted, type Reader, type Writer } from './players'

const month = 30 * 86400000
type Pilot = GenericId<'players'>
type Channel = GenericId<'friends'> | GenericId<'systems'>

async function room(ctx: Reader, value: string, pilot: Pilot) {
  const id = ctx.db.normalizeId('systems', value)
  const s = id && (await ctx.db.get(id))
  if (!s?.host || !s.lease || s.lease.expires <= Date.now() || !s.crew || s.crew.generation !== s.generation)
    return
  const sid = (await ctx.auth.getUserIdentity())?.sid
  if (
    typeof sid === 'string' &&
    s.crew.sessions.includes(sid) &&
    (s.owner === pilot || (await friends(ctx, s.owner, pilot)))
  )
    return s
}

// Use the friendship itself as the DM channel. A new friendship starts fresh.
async function access(ctx: Reader, value: string) {
  const me = await admitted(ctx)
  if (!me || !process.env.APOGEE_ROOM_KEY) return
  const id = ctx.db.normalizeId('friends', value)
  if (id) {
    const edge = await ctx.db.get(id)
    if (edge?.accepted && (edge.from === me._id || edge.to === me._id)) return { me, channel: id }
  } else {
    const s = await room(ctx, value, me._id)
    if (s) return { me, channel: s._id }
  }
}
const readState = (ctx: Reader, pilot: Pilot, channel: Channel) =>
  ctx.db
    .query('chatReads')
    .withIndex('by_pilot_channel', (q) => q.eq('pilot', pilot).eq('channel', channel))
    .unique()
const recent = (ctx: Reader, channel: Channel, before = Number.MAX_SAFE_INTEGER) =>
  ctx.db
    .query('chatMessages')
    .withIndex('by_channel', (q) =>
      q
        .eq('channel', channel)
        .gt('_creationTime', Date.now() - month)
        .lt('_creationTime', before),
    )
    .order('desc')

export const channels = queryGeneric({
  args: { system: v.optional(v.string()) },
  handler: async (ctx: Reader, { system }) => {
    const me = await admitted(ctx)
    if (!me || !process.env.APOGEE_ROOM_KEY) return []
    async function describe(pilot: Pilot, id: Channel, name: string, system: boolean) {
      const latest = await recent(ctx, id).first()
      const state = await readState(ctx, pilot, id)
      return {
        id,
        name,
        system,
        muted: !!state?.muted,
        at: latest?._creationTime ?? 0,
        unread: !!latest && latest.author !== pilot && latest._creationTime > (state?.seen ?? 0),
      }
    }
    const result = []
    const s = system && (await room(ctx, system, me._id))
    if (s) result.push(await describe(me._id, s._id, s.name, true))
    const outgoing = await ctx.db
      .query('friends')
      .withIndex('by_from', (q) => q.eq('from', me._id))
      .collect()
    const incoming = await ctx.db
      .query('friends')
      .withIndex('by_to', (q) => q.eq('to', me._id))
      .collect()
    for (const edge of [...incoming, ...outgoing]) {
      if (!edge.accepted) continue
      const other = await ctx.db.get(edge.from === me._id ? edge.to : edge.from)
      if (other) result.push(await describe(me._id, edge._id, other.displayName, false))
    }
    return result.sort(
      (a, b) => Number(b.system) - Number(a.system) || b.at - a.at || a.name.localeCompare(b.name),
    )
  },
})

export const history = queryGeneric({
  args: { id: v.string(), before: v.optional(v.number()) },
  handler: async (ctx: Reader, { id, before }) => {
    const auth = await access(ctx, id)
    if (!auth) return null
    const rows = await recent(ctx, auth.channel, before).take(31)
    return {
      more: rows.length > 30,
      messages: rows
        .slice(0, 30)
        .reverse()
        .map((row) => ({
          id: row._id,
          name: row.name,
          body: row.body,
          mine: row.author === auth.me._id,
          at: row._creationTime,
        })),
    }
  },
})

export const mark = mutationGeneric({
  args: { id: v.string(), seen: v.optional(v.number()), muted: v.optional(v.boolean()) },
  handler: async (ctx: Writer, { id, seen, muted }) => {
    const auth = await access(ctx, id)
    if (!auth) return
    const { channel, me } = auth
    const state = await readState(ctx, me._id, channel)
    const next = {
      seen: Math.max(state?.seen ?? 0, Number.isFinite(seen) ? Math.min(seen ?? 0, Date.now() + 1) : 0),
      muted: muted ?? state?.muted ?? false,
    }
    if (state) await ctx.db.patch(state._id, next)
    else await ctx.db.insert('chatReads', { pilot: me._id, channel, ...next })
  },
})

export const send = mutationGeneric({
  args: { id: v.string(), text: v.string(), nonce: v.string() },
  handler: async (ctx: Writer, { id, text, nonce }) => {
    const auth = await access(ctx, id)
    if (!auth) return 'Chat unavailable.'
    const body = text.trim()
    if (
      !body ||
      body.length > 500 ||
      /[\p{Cc}\p{Bidi_Control}]/u.test(body.replaceAll('\n', '')) ||
      !nonce ||
      nonce.length > 64
    )
      return 'Use up to 500 characters of plain text.'
    const { channel, me } = auth
    const prior = await ctx.db
      .query('chatMessages')
      .withIndex('by_nonce', (q) => q.eq('author', me._id).eq('nonce', nonce))
      .unique()
    if (prior) return prior.channel === channel && prior.body === body ? null : 'Message already sent.'
    const burst = await ctx.db
      .query('chatMessages')
      .withIndex('by_author', (q) => q.eq('author', me._id).gt('_creationTime', Date.now() - 5000))
      .take(6)
    if (burst.length === 6) return 'Sending too quickly. Try again in a few seconds.'
    await ctx.db.insert('chatMessages', { channel, author: me._id, name: me.displayName, body, nonce })
    return null
  },
})
export const cleanup = internalMutationGeneric({
  args: {},
  handler: async (ctx: Writer) => {
    const rows = await ctx.db
      .query('chatMessages')
      .withIndex('by_creation_time', (q) => q.lte('_creationTime', Date.now() - month))
      .take(500)
    for (const row of rows) await ctx.db.delete(row._id)
    if (rows.length === 500)
      await ctx.scheduler.runAfter(0, makeFunctionReference<'mutation'>('chat:cleanup'), {})
  },
})
