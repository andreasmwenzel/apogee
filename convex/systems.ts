import { allowsSystemMode } from '../src/hosted/access'
import { mutationGeneric, queryGeneric } from 'convex/server'
import { v } from 'convex/values'
import { color } from './schema'
import { admitted, type Player, type Reader, type Writer } from './players'

// Keep the directory independent of room heartbeats and checkpoint writes.
// Accounts without a count read the owner index until their next creation.
export async function ownedCount(ctx: Reader, pilot: Player) {
  if (pilot.systemCount !== undefined) return pilot.systemCount
  return (
    await ctx.db
      .query('systems')
      .withIndex('by_owner', (q) => q.eq('owner', pilot._id))
      .collect()
  ).length
}

export const list = queryGeneric({
  args: {},
  handler: async (ctx: Reader) => {
    const player = await admitted(ctx)
    if (!player) return null
    const rows = await ctx.db
      .query('systems')
      .withIndex('by_owner', (q) => q.eq('owner', player._id))
      .order('desc')
      .collect()
    return {
      ...(process.env.APOGEE_ROOM_KEY && { hosting: true }),
      role: player.role,
      pilot: player.displayName,
      systems: rows.map(
        ({ _id, name, mode, systemTime, primaryColor, shared, allowRequests, developerMode }) => ({
          id: _id,
          ...(shared && { shared }),
          ...(developerMode && { developerMode: true }),
          ...(allowRequests && !shared && { allowRequests: true }),
          name,
          mode,
          systemTime,
          primaryColor: primaryColor ?? null,
          selected: _id === player.selectedSystem,
        }),
      ),
    }
  },
})

export const create = mutationGeneric({
  args: {
    name: v.string(),
    mode: v.union(v.literal('career'), v.literal('sandbox')),
    primaryColor: color,
    shared: v.optional(v.boolean()),
    developerMode: v.optional(v.boolean()),
  },
  handler: async (ctx: Writer, args) => {
    const player = await admitted(ctx)
    const name = args.name.trim()
    if (!player || !name || name.length > 40 || /\p{Cc}/u.test(name)) return false
    if (!allowsSystemMode(player, args)) return false
    if (args.shared && !process.env.APOGEE_ROOM_KEY) return false
    const systemCount = (await ownedCount(ctx, player)) + 1
    const id = await ctx.db.insert('systems', {
      owner: player._id,
      ...(args.developerMode && { developerMode: true }),
      ...(args.shared && { shared: true, host: true }),
      name,
      mode: args.mode,
      systemTime: Date.now() / 1000,
      primaryColor: args.primaryColor,
      revision: 0,
    })
    await ctx.db.patch(player._id, { selectedSystem: id, systemCount })
    return true
  },
})

export const select = mutationGeneric({
  args: { id: v.string() },
  handler: async (ctx: Writer, args) => {
    const player = await admitted(ctx)
    if (!player) return false
    const id = ctx.db.normalizeId('systems', args.id)
    if (!id || (await ctx.db.get(id))?.owner !== player._id) return false
    await ctx.db.patch(player._id, { selectedSystem: id })
    return true
  },
})

// Allow six missed five-second check-ins before treating a disconnected device as idle.
const activeWindow = 30_000

export const open = mutationGeneric({
  args: { id: v.string(), run: v.string(), transfer: v.optional(v.string()) },
  handler: async (ctx: Writer, { id, run, transfer }) => {
    const player = await admitted(ctx)
    const session = (await ctx.auth.getUserIdentity())?.sid
    const key = ctx.db.normalizeId('systems', id)
    if (!player || !key || typeof session !== 'string' || player.selectedSystem !== key) return null
    const system = await ctx.db.get(key)
    if (!system || system.owner !== player._id || !allowsSystemMode(player, system)) return null
    const play = player.playing
    const now = Date.now()
    // Check and replace in the same transaction. A stale prompt cannot evict a newer run.
    if (play && play.session !== session && (play.activeUntil ?? 0) > now && play.run !== transfer)
      return { transfer: play.run, theme: player.theme ?? 'cobalt' }
    await ctx.db.patch(player._id, {
      playing: { system: key, run, session, sequence: 0, activeUntil: now + activeWindow },
    })
    return {
      id: key,
      ...(system.developerMode && { developerMode: true }),
      ...(system.host && { host: true }),
      ...(system.shared && { shared: true }),
      ...(process.env.APOGEE_ROOM_KEY && { hosting: true, allowRequests: system.allowRequests }),
      revision: system.revision,
      head: system.head,
      playerId: player._id,
      name: system.name,
      primaryColor: system.primaryColor ?? null,
      theme: player.theme ?? 'cobalt',
      pilot: player.displayName,
      mode: system.mode,
      systemTime: system.systemTime,
    }
  },
})

export const checkpoint = mutationGeneric({
  args: {
    run: v.string(),
    sequence: v.number(),
    systemTime: v.number(),
    leaving: v.optional(v.boolean()),
    presence: v.optional(v.boolean()),
  },
  handler: async (ctx: Writer, { run, sequence, systemTime, leaving, presence }) => {
    const player = await admitted(ctx)
    const play = player?.playing
    if (
      !play ||
      play.run !== run ||
      play.session !== (await ctx.auth.getUserIdentity())?.sid ||
      !Number.isSafeInteger(sequence) ||
      sequence <= play.sequence
    )
      return false
    const system = await ctx.db.get(play.system)
    if (
      !system ||
      system.owner !== player._id ||
      !Number.isFinite(systemTime) ||
      (!presence && (system.host || system.head || systemTime < system.systemTime)) ||
      systemTime >= 253402300800
    )
      return false
    if (!presence) await ctx.db.patch(play.system, { systemTime })
    await ctx.db.patch(player._id, {
      playing: leaving ? undefined : { ...play, sequence, activeUntil: Date.now() + activeWindow },
    })
    return true
  },
})
