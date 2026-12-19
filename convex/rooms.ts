import { mutationGeneric } from 'convex/server'
import { connection, friends } from './friends'
import { personalSaves } from './snapshots'
import { parseSave } from '../src/fleet/snapshot'
import { v } from 'convex/values'
import { admitted, type Writer } from './players'

// The server keeps this credential outside pilot sessions. Final persistence
// remains possible after logout revokes the host's access token.
const credentials = { secret: v.string(), id: v.string(), writer: v.string() }
const authority = { ...credentials, generation: v.number() }
async function systemFor(ctx: Writer, args: { secret: string; id: string }, preparing = false) {
  if (!process.env.APOGEE_ROOM_KEY || args.secret !== process.env.APOGEE_ROOM_KEY) throw Error('Unavailable')
  const id = ctx.db.normalizeId('systems', args.id)
  const system = id && (await ctx.db.get(id))
  if (!system || (!system.host && !preparing)) throw Error('No server session')
  return system
}
const transition = v.object({ head: v.string(), ticket: v.string(), attempt: v.string() })
async function pending(
  ctx: Writer,
  system: Awaited<ReturnType<typeof systemFor>>,
  change: { head: string; ticket: string; attempt: string },
) {
  const id = ctx.db.normalizeId('visits', change.ticket)
  const row = id && (await ctx.db.get(id))
  if (
    !row ||
    row.accepted ||
    row.system !== system._id ||
    !row.attempt ||
    row.attempt !== change.attempt ||
    row.expires <= Date.now() ||
    system.shared ||
    system.host ||
    system.lease ||
    system.head !== change.head ||
    !system.allowRequests ||
    row._creationTime < (system.openedAt ?? 0) ||
    (await connection(ctx, system.owner, row.pilot))?._id !== row.friendship
  )
    throw Error('Stale transfer')
  return row
}
const lease = (writer: string) => ({ writer, expires: Date.now() + 30000 })
export const acquire = mutationGeneric({
  args: {
    ...credentials,
    run: v.string(),
    guest: v.optional(v.boolean()),
    transition: v.optional(transition),
  },
  handler: async (ctx: Writer, args) => {
    const system = await systemFor(ctx, args, !!args.transition)
    if (
      system.developerMode &&
      (system.mode !== 'sandbox' || (await ctx.db.get(system.owner))?.role !== 'admin')
    )
      throw Error('Developer access required')
    if (args.transition) await pending(ctx, system, args.transition)
    const pilot = await admitted(ctx)
    const guest = pilot && args.guest && system.shared && (await friends(ctx, system.owner, pilot._id))
    if (
      !guest &&
      (pilot?._id !== system.owner ||
        pilot.playing?.run !== args.run ||
        pilot.playing.system !== system._id ||
        pilot.playing.session !== (await ctx.auth.getUserIdentity())?.sid)
    )
      throw Error('Inactive host')
    if (system.lease && system.lease.expires > Date.now() && system.lease.writer !== args.writer)
      throw Error('Busy')
    const row = await ctx.db
      .query('roomFiles')
      .withIndex('by_revision', (q) => q.eq('system', system._id).eq('revision', system.revision))
      .unique()
    const personal =
      !row && !system.shared && system.head
        ? await personalSaves(ctx, system._id, system.mode, system.head, system.developerMode)
        : undefined
    if (system.revision && !row && !personal) throw Error('Missing room')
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
    if (!args.transition) await ctx.db.patch(system._id, { generation, lease: lease(args.writer) })
    return {
      generation,
      upload: args.transition ? await ctx.storage.generateUploadUrl() : undefined,
      json,
      personal,
      shared: !!system.shared,
      owner: system.owner,
      ownerName: (await ctx.db.get(system.owner))?.displayName ?? 'Pilot',
      elapsed: system.shared
        ? Math.max(0, (Date.now() - (row?._creationTime ?? system._creationTime)) / 1000)
        : 0,
      revision: system.revision,
      epoch: system.systemTime,
      career: system.mode === 'career',
      developerMode: system.mode === 'sandbox' && !!system.developerMode,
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
  args: {
    ...authority,
    crew: v.optional(
      v.object({
        sequence: v.number(),
        members: v.array(v.object({ pilot: v.string(), session: v.string() })),
      }),
    ),
    release: v.optional(v.boolean()),
    replaceWriter: v.optional(v.string()),
    run: v.optional(v.string()),
  },
  handler: async (ctx: Writer, args) => {
    const system = await leased(ctx, args)
    let crew = system.crew
    const removed: string[] = []
    if (
      args.crew &&
      !args.release &&
      (crew?.generation !== args.generation || args.crew.sequence > crew.sequence)
    ) {
      const sessions: string[] = []
      for (const member of args.crew.members) {
        const id = ctx.db.normalizeId('players', member.pilot)
        if (id && (id === system.owner || (await friends(ctx, system.owner, id))))
          sessions.push(member.session)
        else removed.push(member.session)
      }
      crew = { generation: args.generation, sequence: args.crew.sequence, sessions }
    }
    await ctx.db.patch(system._id, {
      crew: args.release ? undefined : crew,
      lease: args.release ? undefined : lease(args.replaceWriter ?? args.writer),
    })
    const owner = await ctx.db.get(system.owner)
    const current =
      (!system.developerMode || owner?.role === 'admin') && (!args.run || owner?.playing?.run === args.run)
    return args.crew ? { current, removed } : current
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
    transfer: v.optional(v.object({ change: transition, run: v.string() })),
  },
  handler: async (ctx: Writer, args) => {
    const system = args.transfer ? await systemFor(ctx, args, true) : await leased(ctx, args)
    if (args.transfer) {
      const ticket = await pending(ctx, system, args.transfer.change)
      const player = await ctx.db.get(system.owner)
      if (
        player?.playing?.run !== args.transfer.run ||
        player.playing.system !== system._id ||
        args.generation !== (system.generation ?? 0) + 1
      )
        throw Error('Run changed')
      await ctx.db.patch(system._id, { host: true, generation: args.generation })
      await ctx.db.patch(ticket._id, { accepted: true, expires: Date.now() + 45000 })
    }
    const revision = args.base + 1
    const prior = await ctx.db
      .query('roomFiles')
      .withIndex('by_revision', (q) => q.eq('system', system._id).eq('revision', revision))
      .unique()
    if (prior?.operation === args.operation) return revision
    if (
      system.revision !== args.base ||
      (system.shared && args.rewind) ||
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

// Publish the room's last playable fleet and both revert targets atomically.
// The browser never resumes from the older pre-visit head.
export const finish = mutationGeneric({
  args: { ...authority, base: v.number(), files: v.array(v.string()) },
  handler: async (ctx: Writer, args) => {
    const system = await leased(ctx, args)
    if (system.shared || system.revision !== args.base || !args.files.length || args.files.length > 3)
      throw Error('Stale handoff')
    const arriving = await ctx.db
      .query('visits')
      .withIndex('by_system', (q) =>
        q.eq('system', system._id).eq('accepted', true).gt('expires', Date.now()),
      )
      .first()
    if (arriving) return false
    let revision = system.revision
    const operations = new Set<string>()
    let head: string | undefined
    let time = system.systemTime
    for (const raw of args.files) {
      const file = ctx.db.system.normalizeId('_storage', raw)
      const meta = file && (await ctx.db.system.get('_storage', file))
      if (!meta || !file || meta.size > 4 * 1024 * 1024) throw Error('Invalid handoff')
      const data = await ctx.storage.get(file)
      if (!data) throw Error('Missing handoff')
      const save = parseSave(await data.text(), system._id, system.mode, system.developerMode)
      if (
        await ctx.db
          .query('snapshots')
          .withIndex('by_operation', (q) => q.eq('system', system._id).eq('operation', save.operation))
          .first()
      )
        throw Error('Duplicate handoff')
      head = save.operation
      operations.add(head)
      for (const ref of [save.world.launchSnapshot, save.world.segmentSnapshot]) {
        if (ref && !operations.has(ref)) throw Error('Incomplete handoff')
      }
      time = save.world.fleet.clock
      await ctx.db.insert('snapshots', {
        system: system._id,
        operation: head,
        revision: ++revision,
        file,
        time,
        digest: meta.sha256,
        sha256: meta.sha256,
      })
    }
    if (time < system.systemTime) throw Error('Stale handoff')
    await ctx.db.patch(system._id, {
      revision,
      head,
      systemTime: time,
      host: undefined,
      lease: undefined,
      crew: undefined,
    })
    return true
  },
})
