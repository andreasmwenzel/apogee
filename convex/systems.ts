import { mutationGeneric, queryGeneric } from 'convex/server'
import { v } from 'convex/values'
import { admitted, type Reader, type Writer } from './players'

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
      pilot: player.displayName,
      systems: rows.map(({ _id, name, mode, systemTime }) => ({
        id: _id,
        name,
        mode,
        systemTime,
        selected: _id === player.selectedSystem,
      })),
    }
  },
})

export const create = mutationGeneric({
  args: { name: v.string(), mode: v.union(v.literal('career'), v.literal('sandbox')) },
  handler: async (ctx: Writer, args) => {
    const player = await admitted(ctx)
    const name = args.name.trim()
    if (!player || !name || name.length > 40 || /\p{Cc}/u.test(name)) return false
    const id = await ctx.db.insert('systems', {
      owner: player._id,
      name,
      mode: args.mode,
      systemTime: Date.now() / 1000,
      revision: 0,
    })
    await ctx.db.patch(player._id, { selectedSystem: id })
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
