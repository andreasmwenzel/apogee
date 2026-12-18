import { mutationGeneric } from 'convex/server'
import { v } from 'convex/values'
import { admitted, type Writer } from './players'

// The server keeps this credential outside pilot sessions. Final persistence
// remains possible after logout revokes the host's access token.
const credentials = { secret: v.string(), id: v.string(), writer: v.string() }
const authority = { ...credentials, generation: v.number() }
async function systemFor(ctx: Writer, args: { secret: string; id: string }) {
  if (!process.env.APOGEE_ROOM_KEY || args.secret !== process.env.APOGEE_ROOM_KEY) throw Error('Unavailable')
  const id = ctx.db.normalizeId('systems', args.id)
  const system = id && (await ctx.db.get(id))
  if (!system?.host) throw Error('No Host system')
  return system
}
const lease = (writer: string) => ({ writer, expires: Date.now() + 30000 })
export const acquire = mutationGeneric({
  args: { ...credentials, run: v.string() },
  handler: async (ctx: Writer, args) => {
    const system = await systemFor(ctx, args)
    const pilot = await admitted(ctx)
    if (
      pilot?._id !== system.owner ||
      pilot.playing?.run !== args.run ||
      pilot.playing.system !== system._id ||
      pilot.playing.session !== (await ctx.auth.getUserIdentity())?.sid
    )
      throw Error('Inactive host')
    if (system.lease && system.lease.expires > Date.now() && system.lease.writer !== args.writer)
      throw Error('Busy')
    const row = await ctx.db
      .query('roomFiles')
      .withIndex('by_revision', (q) => q.eq('system', system._id).eq('revision', system.revision))
      .unique()
    if (system.revision && !row) throw Error('Missing room')
    let json: string | undefined
    if (row) {
      if ((await ctx.db.system.get('_storage', row.file))?.sha256 !== row.sha256) throw Error('Missing file')
      const file = await ctx.storage.get(row.file)
      if (!file) throw Error('Missing room')
      json = await file.text()
    }
    const generation =
      system.lease?.writer === args.writer && system.lease.expires > Date.now()
        ? (system.generation ?? 1)
        : (system.generation ?? 0) + 1
    await ctx.db.patch(system._id, { generation, lease: lease(args.writer) })
    return {
      generation,
      json,
      revision: system.revision,
      epoch: system.systemTime,
      career: system.mode === 'career',
    }
  },
})
async function leased(ctx: Writer, args: { secret: string; id: string; writer: string; generation: number }) {
  const system = await systemFor(ctx, args)
  if (
    system.generation !== args.generation ||
    system.lease?.writer !== args.writer ||
    system.lease.expires <= Date.now()
  )
    throw Error('Expired lease')
  return system
}
export const renew = mutationGeneric({
  args: { ...authority, release: v.optional(v.boolean()), run: v.optional(v.string()) },
  handler: async (ctx: Writer, args) => {
    const system = await leased(ctx, args)
    await ctx.db.patch(system._id, { lease: args.release ? undefined : lease(args.writer) })
    return !args.run || (await ctx.db.get(system.owner))?.playing?.run === args.run
  },
})
export const upload = mutationGeneric({
  args: authority,
  handler: async (ctx: Writer, args) => {
    await leased(ctx, args)
    return ctx.storage.generateUploadUrl()
  },
})
export const save = mutationGeneric({
  args: {
    ...authority,
    file: v.string(),
    base: v.number(),
    operation: v.string(),
    time: v.number(),
    rewind: v.boolean(),
  },
  handler: async (ctx: Writer, args) => {
    const system = await leased(ctx, args)
    const revision = args.base + 1
    const prior = await ctx.db
      .query('roomFiles')
      .withIndex('by_revision', (q) => q.eq('system', system._id).eq('revision', revision))
      .unique()
    if (prior?.operation === args.operation) return revision
    if (
      system.revision !== args.base ||
      !Number.isFinite(args.time) ||
      args.time < 0 ||
      args.time >= 253402300800 ||
      (!args.rewind && args.time < system.systemTime)
    )
      throw Error('Stale room')
    const file = ctx.db.system.normalizeId('_storage', args.file)
    const meta = file && (await ctx.db.system.get('_storage', file))
    if (
      !file ||
      !meta ||
      meta.size > 4 * 1024 * 1024 ||
      (await ctx.db
        .query('roomFiles')
        .withIndex('by_file', (q) => q.eq('file', file))
        .first())
    )
      throw Error('Invalid room file')
    await ctx.db.insert('roomFiles', {
      system: system._id,
      revision,
      file,
      operation: args.operation,
      sha256: meta.sha256,
      rewind: args.rewind,
    })
    await ctx.db.patch(system._id, { revision, systemTime: args.time, lease: lease(args.writer) })
    return revision
  },
})
