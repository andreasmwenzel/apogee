import { pilotSnapshot } from '../src/cooperative/session.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profiles, scenarios, scenario, replay, type Event } from './harness/launch/network.ts'
import { Prediction } from '../src/cooperative/prediction.ts'
import { required } from '../src/required.ts'

// Regression ceilings for the stock four-second trials. A stale position
// remains in the aggregate report, but can't stand in for usable guidance.
for (const kind of scenarios)
  await test(kind + ' converges over five ordered network profiles', () => {
    for (const profile of profiles)
      for (const seed of [1, 42, 98]) {
        const r = scenario(kind, profile, seed)
        const context = kind + ' ' + profile.name + ' seed ' + seed
        assert.equal(r.missing, 0, context)
        assert.ok(r.localSamples >= 220 && r.remoteSamples > 25, context)
        assert.ok(r.unmatched <= 15 + profile.stall * 0.06, context)
        // A stalled breakup can hide a 6 m/s rebound throughout the half-second
        // prediction window. The same ceiling applies to either pilot's nose.
        const unseen = kind === 'breakup' && profile.stall ? 6 * 0.5 : 0
        assert.ok(required(r.freshP95) < (unseen || (profile.stall ? 1 : 0.05)), context)
        assert.ok(required(r.localP95) < (unseen || (profile.stall ? 2 : 0.05)), context)
        assert.ok(r.maxCorrection < (profile.stall ? 3 : 0.5), context)
        assert.ok(r.staleMs <= profile.stall, context)
        assert.ok(r.ackMs <= profile.stall + profile.latency + 2 * profile.jitter + 100, context)
        assert.ok(r.lastDivergence <= 60 + (profile.stall + profile.latency) * 0.06, context)
        if (kind === 'burst') assert.equal(r.maxPending, 4, context)
      }
  })
await test('seeded packet replay reproduces the authoritative checkpoint after a pending burst', () => {
  const events: Event[] = []
  const one = scenario('burst', profiles[4], 42, events)
  const two = scenario('burst', profiles[4], 42)
  assert.deepEqual({ ...one, authoritative: undefined, cost: [] }, { ...two, cost: [] })
  const player = new Prediction()
  for (const event of events) replay(player, event)
  assert.equal(player.outstanding, 0)
  assert.equal(player.session.state.f?.stages.length, 2)
  assert.deepEqual(
    JSON.parse(JSON.stringify(pilotSnapshot(player.session.state))),
    JSON.parse(JSON.stringify(one.authoritative)),
  )
})
