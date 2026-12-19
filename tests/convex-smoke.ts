import type { Writer } from '../convex/players'
import { internalMutationGeneric, internalActionGeneric, makeFunctionReference } from 'convex/server'

// This test action exists only in the disposable backend.
const migrate = makeFunctionReference<
  'mutation',
  { workosId: string; verified: boolean },
  { id: string; displayName: string; role: string } | null
>('players:migrateOwner')
export const check = internalActionGeneric({
  args: {},
  handler: async (ctx) => {
    const workosId = 'user_test_owner'
    if (await ctx.runMutation(migrate, { workosId: 'user_visitor', verified: true }))
      throw Error('Admitted visitor')
    if (await ctx.runMutation(migrate, { workosId, verified: false }))
      throw Error('Admitted unverified owner')
    const first = () => ctx.runMutation(migrate, { workosId, verified: true })
    const [a, b] = await Promise.all([first(), first()])
    if (!a || a.role !== 'admin' || a.id !== b?.id || a.id !== (await first())?.id)
      throw Error('Owner migration failed')
    return a.id
  },
})

// Only this disposable project grants the synthetic owner developer tools.
export const developer = internalMutationGeneric({
  args: {},
  handler: async (ctx: Writer) => {
    const pilot = await ctx.db
      .query('players')
      .withIndex('by_workos_id', (q) => q.eq('workosId', 'user_test_owner'))
      .unique()
    if (!pilot) throw Error('Missing test pilot')
    await ctx.db.patch(pilot._id, { isDeveloper: true })
  },
})

// An existing system owned by someone else, even while admission is owner-only.
export const foreignSystem = internalMutationGeneric({
  args: {},
  handler: async (ctx) => {
    const owner = await ctx.db.insert('players', {
      workosId: 'user_other',
      displayName: 'Kit',
      role: 'player',
    })
    return ctx.db.insert('systems', { owner, name: 'Private', mode: 'career', systemTime: 42, revision: 0 })
  },
})
