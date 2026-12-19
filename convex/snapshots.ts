import { allowsSystemMode } from '../src/hosted/access'
import { mutationGeneric } from 'convex/server'
import { v, type GenericId } from 'convex/values'
import { admitted, type Writer } from './players'
import { parseSave } from '../src/fleet/snapshot'

// File reads, claims and the head update share one Convex transaction.
const limit = 4 * 1024 * 1024
async function access(ctx: Writer, run: string) {
  const player = await admitted(ctx)
  const play = player?.playing
  if (!player || !play || play.run !== run || play.session !== (await ctx.auth.getUserIdentity())?.sid)
    throw Error('Inactive run')
  const system = await ctx.db.get(play.system)
  if (!system || system.host || system.owner !== player._id) throw Error('System unavailable')
  if (!allowsSystemMode(player, system)) throw Error('Admin access required')
  return { player, system }
}
const operation = (ctx: Writer, system: Awaited<ReturnType<typeof access>>['system']['_id'], id: string) =>
  ctx.db
    .query('snapshots')
    .withIndex('by_operation', (q) => q.eq('system', system).eq('operation', id))
    .unique()

export const begin = mutationGeneric({
  args: { run: v.string(), base: v.number(), operation: v.string(), bytes: v.number(), digest: v.string() },
  handler: async (ctx: Writer, args) => {
    const { player, system } = await access(ctx, args.run)
    if (
      !Number.isSafeInteger(args.bytes) ||
      args.bytes < 1 ||
      args.bytes > limit ||
      !/^\w[\w-]{0,127}$/.test(args.operation) ||
      !/^[a-f0-9]{64}$/.test(args.digest)
    )
      throw Error('Invalid upload')
    const prior = await operation(ctx, system._id, args.operation)
    if (prior && prior.digest === args.digest) return { revision: prior.revision }
    if (prior || args.base !== system.revision) return { conflict: true }
    const now = Date.now()
    const recent = await ctx.db
      .query('uploads')
      .withIndex('by_run', (q) => q.eq('player', player._id).eq('run', args.run))
      .order('desc')
      .take(20)
    if (recent.length === 20 && recent[19]._creationTime > now - 60000) throw Error('Upload limit reached')
    const intent = await ctx.db.insert('uploads', {
      ...args,
      player: player._id,
      system: system._id,
      expires: now + 300000,
    })
    return { intent, url: await ctx.storage.generateUploadUrl() }
  },
})

async function contents(ctx: Writer, id: GenericId<'_storage'>, intent: string | undefined, digest: string) {
  const blob = await ctx.storage.get(id)
  if (!blob || blob.size > limit + 256) throw Error('Missing snapshot')
  // Server handoffs are written under a lease and have no browser upload envelope.
  if (!intent) {
    if ((await ctx.db.system.get('_storage', id))?.sha256 !== digest) throw Error('Damaged handoff')
    return blob.text()
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const prefix = new TextEncoder().encode('apogee-1 ' + intent + '\n')
  if (!prefix.every((byte, i) => byte === bytes[i])) throw Error('Unrelated file')
  const payload = bytes.slice(prefix.length)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', payload))
  if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== digest)
    throw Error('Damaged snapshot')
  return new TextDecoder('utf-8', { fatal: true }).decode(payload)
}

export const commit = mutationGeneric({
  args: { run: v.string(), intent: v.id('uploads'), file: v.string() },
  handler: async (ctx: Writer, { run, intent, file: raw }) => {
    const file = ctx.db.system.normalizeId('_storage', raw)
    if (!file) throw Error('Invalid storage ID')
    const { player, system } = await access(ctx, run)
    const pending = await ctx.db.get(intent)
    if (!pending || pending.system !== system._id || pending.player !== player._id || pending.run !== run)
      throw Error('Unknown upload')
    const prior = await operation(ctx, system._id, pending.operation)
    if (prior?.intent === intent && prior.file === file) return prior.revision
    if (prior || pending.expires <= Date.now() || pending.base !== system.revision) return null
    const metadata = await ctx.db.system.get('_storage', file)
    if (
      !metadata ||
      metadata.size !== pending.bytes + new TextEncoder().encode('apogee-1 ' + intent + '\n').length ||
      (await ctx.db
        .query('snapshots')
        .withIndex('by_file', (q) => q.eq('file', file))
        .first())
    )
      throw Error('Invalid file')
    const json = await contents(ctx, file, intent, pending.digest)
    const save = parseSave(json, system._id, system.mode, system.developerMode)
    if (save.operation !== pending.operation) throw Error('Wrong save')
    const time = save.world.fleet.clock
    if (save.restoredFrom) {
      const target = await operation(ctx, system._id, save.restoredFrom)
      if (!target) throw Error('Unknown target')
      const previous = parseSave(
        await contents(ctx, target.file, target.intent, target.digest),
        system._id,
        system.mode,
        system.developerMode,
      )
      if (JSON.stringify(previous.world) !== JSON.stringify(save.world))
        throw Error('Restore target mismatch')
    } else if (time < system.systemTime) throw Error('Restore required')
    const references = [save.world.launchSnapshot, save.world.segmentSnapshot]
    for (const ref of references)
      if (ref && ref !== save.operation && !(await operation(ctx, system._id, ref)))
        throw Error('Missing save target')
    const revision = system.revision + 1
    await ctx.db.insert('snapshots', {
      system: system._id,
      operation: save.operation,
      revision,
      time,
      file,
      sha256: metadata.sha256,
      digest: pending.digest,
      intent,
      restoredFrom: save.restoredFrom,
    })
    await ctx.db.patch(system._id, { head: save.operation, systemTime: time, revision })
    return revision
  },
})

// Authenticate every download. No public, reusable storage URL leaves Convex.
export const read = mutationGeneric({
  args: { run: v.string(), operation: v.optional(v.string()), revision: v.optional(v.number()) },
  handler: async (ctx: Writer, args) => {
    const { system } = await access(ctx, args.run)
    const row =
      args.revision !== undefined
        ? await ctx.db
            .query('snapshots')
            .withIndex('by_revision', (q) => q.eq('system', system._id).eq('revision', args.revision ?? 0))
            .unique()
        : await operation(ctx, system._id, args.operation ?? system.head ?? '')
    if (!row) return null
    const metadata = await ctx.db.system.get('_storage', row.file)
    if (metadata?.sha256 !== row.sha256) throw Error('Missing or damaged snapshot')
    return { json: await contents(ctx, row.file, row.intent, row.digest), revision: row.revision }
  },
})

export async function personalSaves(
  ctx: Writer,
  id: Awaited<ReturnType<typeof access>>['system']['_id'],
  mode: 'career' | 'sandbox',
  head: string,
  developerMode = false,
) {
  async function read(idOfSave: string) {
    const row = await operation(ctx, id, idOfSave)
    if (!row) throw Error('Missing Personal save')
    const json = await contents(ctx, row.file, row.intent, row.digest)
    const data = parseSave(json, id, mode, developerMode)
    if (data.operation !== idOfSave) throw Error('Wrong save')
    return { json, world: data.world }
  }
  const current = await read(head)
  const targets: string[] = []
  for (const key of [current.world.launchSnapshot, current.world.segmentSnapshot]) {
    if (key) targets.push(key === head ? current.json : (await read(key)).json)
  }
  return { json: current.json, targets }
}
