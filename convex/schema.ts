import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  revokedSessions: defineTable({ sessionId: v.string() }).index('by_session', ['sessionId']),
  players: defineTable({
    selectedSystem: v.optional(v.id('systems')),
    workosId: v.string(),
    displayName: v.string(),
    role: v.union(v.literal('admin'), v.literal('player')),
  }).index('by_workos_id', ['workosId']),
  systems: defineTable({
    owner: v.id('players'),
    name: v.string(),
    systemTime: v.number(),
    revision: v.number(),
    mode: v.union(v.literal('career'), v.literal('sandbox')),
  }).index('by_owner', ['owner']),
})
