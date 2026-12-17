import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export const theme = v.union(v.literal('cobalt'), v.literal('mint'), v.literal('coral'), v.literal('violet'))
export const color = v.union(v.literal('red'), v.literal('blue'), v.literal('green'))
export const scale = v.union(v.literal(0.65), v.literal(1), v.literal(1.25), v.literal('full'))

export default defineSchema({
  revokedSessions: defineTable({ sessionId: v.string() }).index('by_session', ['sessionId']),
  players: defineTable({
    playing: v.optional(
      v.object({
        system: v.id('systems'),
        run: v.string(),
        session: v.string(),
        sequence: v.number(),
      }),
    ),
    theme: v.optional(theme),
    selectedSystem: v.optional(v.id('systems')),
    workosId: v.string(),
    displayName: v.string(),
    role: v.union(v.literal('admin'), v.literal('player')),
  }).index('by_workos_id', ['workosId']),
  systems: defineTable({
    owner: v.id('players'),
    name: v.string(),
    // Systems created before color selection keep their original appearance.
    primaryColor: v.optional(color),
    scale: v.optional(scale),
    rotation: v.optional(v.boolean()),
    systemTime: v.number(),
    revision: v.number(),
    mode: v.union(v.literal('career'), v.literal('sandbox')),
  }).index('by_owner', ['owner']),
})
