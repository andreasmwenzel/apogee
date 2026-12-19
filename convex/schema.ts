import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export const theme = v.union(v.literal('cobalt'), v.literal('mint'), v.literal('coral'), v.literal('violet'))
export const color = v.union(v.literal('red'), v.literal('blue'), v.literal('green'))

export default defineSchema({
  revokedSessions: defineTable({ sessionId: v.string() }).index('by_session', ['sessionId']),
  players: defineTable({
    playing: v.optional(
      v.object({
        system: v.id('systems'),
        run: v.string(),
        session: v.string(),
        sequence: v.number(),
        activeUntil: v.optional(v.number()),
      }),
    ),
    theme: v.optional(theme),
    selectedSystem: v.optional(v.id('systems')),
    workosId: v.string(),
    displayName: v.string(),
    role: v.union(v.literal('admin'), v.literal('player')),
  }).index('by_workos_id', ['workosId']),
  uploads: defineTable({
    system: v.id('systems'),
    player: v.id('players'),
    run: v.string(),
    base: v.number(),
    operation: v.string(),
    bytes: v.number(),
    digest: v.string(),
    expires: v.number(),
  }).index('by_run', ['player', 'run']),
  snapshots: defineTable({
    system: v.id('systems'),
    operation: v.string(),
    revision: v.number(),
    time: v.number(),
    file: v.id('_storage'),
    sha256: v.string(),
    digest: v.string(),
    intent: v.optional(v.id('uploads')),
    restoredFrom: v.optional(v.string()),
  })
    .index('by_operation', ['system', 'operation'])
    .index('by_file', ['file'])
    .index('by_revision', ['system', 'revision']),
  roomFiles: defineTable({
    system: v.id('systems'),
    revision: v.number(),
    file: v.id('_storage'),
    sha256: v.string(),
    operation: v.string(),
    rewind: v.boolean(),
  })
    .index('by_revision', ['system', 'revision'])
    .index('by_file', ['file']),
  visits: defineTable({
    system: v.id('systems'),
    pilot: v.id('players'),
    name: v.string(),
    expires: v.number(),
    accepted: v.boolean(),
    attempt: v.optional(v.string()),
    failed: v.optional(v.boolean()),
  }).index('by_system', ['system', 'accepted', 'expires']),
  systems: defineTable({
    shared: v.optional(v.boolean()),
    invite: v.optional(v.string()),
    // A Personal system is server-owned only during a visit.

    host: v.optional(v.boolean()),
    generation: v.optional(v.number()),
    lease: v.optional(v.object({ writer: v.string(), expires: v.number() })),
    head: v.optional(v.string()),
    owner: v.id('players'),
    name: v.string(),
    // Systems created before color selection keep their original appearance.
    primaryColor: v.optional(color),
    systemTime: v.number(),
    revision: v.number(),
    mode: v.union(v.literal('career'), v.literal('sandbox')),
  })
    .index('by_owner', ['owner'])
    .index('by_invite', ['invite']),
})
