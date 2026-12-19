import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export const theme = v.union(v.literal('cobalt'), v.literal('mint'), v.literal('coral'), v.literal('violet'))
export const color = v.union(v.literal('red'), v.literal('blue'), v.literal('green'))

const invitation = v.optional(v.object({ system: v.id('systems'), expires: v.number() }))
export default defineSchema({
  revokedSessions: defineTable({ sessionId: v.string() }).index('by_session', ['sessionId']),
  chatMessages: defineTable({
    channel: v.union(v.id('friends'), v.id('systems')),
    author: v.id('players'),
    name: v.string(),
    body: v.string(),
    nonce: v.string(),
  })
    .index('by_channel', ['channel'])
    .index('by_author', ['author'])
    .index('by_nonce', ['author', 'nonce']),
  chatReads: defineTable({
    channel: v.union(v.id('friends'), v.id('systems')),
    pilot: v.id('players'),
    seen: v.number(),
    muted: v.boolean(),
  }).index('by_pilot_channel', ['pilot', 'channel']),
  friends: defineTable({
    pair: v.string(),
    from: v.id('players'),
    to: v.id('players'),
    accepted: v.boolean(),
    fromInvite: invitation,
    toInvite: invitation,
  })
    .index('by_from_expiry', ['fromInvite.expires'])
    .index('by_to_expiry', ['toInvite.expires'])
    .index('by_status', ['accepted'])
    .index('by_pair', ['pair'])
    .index('by_from', ['from'])
    .index('by_to', ['to']),
  invitations: defineTable({
    email: v.string(),
    expires: v.number(),
    workosId: v.optional(v.string()),
  }).index('by_email', ['email']),
  players: defineTable({
    email: v.optional(v.string()),
    invitationId: v.optional(v.string()),
    systemCount: v.optional(v.number()),
    friendCode: v.optional(v.string()),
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
  })
    .index('by_email', ['email'])
    .index('by_workos_id', ['workosId'])
    .index('by_code', ['friendCode']),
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
    declined: v.optional(v.boolean()),
    invited: v.optional(v.boolean()),
    friendship: v.id('friends'),
  })
    .index('by_system', ['system', 'accepted', 'expires'])
    .index('by_pilot_system', ['pilot', 'system'])
    .index('by_expiry', ['expires']),
  systems: defineTable({
    developerMode: v.optional(v.boolean()),
    shared: v.optional(v.boolean()),
    allowRequests: v.optional(v.boolean()),
    openedAt: v.optional(v.number()),
    // A Personal system is server-owned only during a visit.

    host: v.optional(v.boolean()),
    generation: v.optional(v.number()),
    crew: v.optional(
      v.object({ generation: v.number(), sequence: v.number(), sessions: v.array(v.string()) }),
    ),
    lease: v.optional(v.object({ writer: v.string(), expires: v.number() })),
    head: v.optional(v.string()),
    owner: v.id('players'),
    name: v.string(),
    // Systems created before color selection keep their original appearance.
    primaryColor: v.optional(color),
    systemTime: v.number(),
    revision: v.number(),
    mode: v.union(v.literal('career'), v.literal('sandbox')),
  }).index('by_owner', ['owner']),
})
