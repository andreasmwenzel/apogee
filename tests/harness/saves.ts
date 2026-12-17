// Can players keep what they already have? Let older revisions write real saves, then open them
// with the current code: every checkpoint, the fleet and both workshops.
import { loadProfile } from '../../src/app/profile.ts'
import { parseCheckpoint } from '../../src/flight/checkpoint.ts'
import { createSession } from '../../src/flight/session.ts'
import { registry } from '../../src/fleet/registry.ts'
import { required } from '../../src/required.ts'
import { record } from '../../src/validation.ts'
import { added, changes, describe, flyRevision, git } from './revisions.ts'

function choose() {
  if (process.argv.length > 2) return process.argv.slice(2)
  // Every release, plus up to eight merges spread across the history of main.
  const tags = git('tag', '--merged', 'origin/main', '--list', 'v*').split('\n').filter(Boolean)
  const merges = git('rev-list', '--first-parent', '--reverse', 'origin/main', '--', 'src').split('\n')
  const count = Math.min(8, merges.length)
  const spread = Array.from(
    { length: count },
    (_, i) => merges[Math.round((i * (merges.length - 1)) / Math.max(1, count - 1))],
  )
  return [...new Set([...tags, ...spread])]
}
// A migration may add fields. Anything the player already had must survive.
const lost = (before: unknown, after: unknown) =>
  changes(before, JSON.parse(JSON.stringify(after))).filter((change) => !added(change))

function openCheckpoint(saved: unknown) {
  const checkpoint = parseCheckpoint(saved)
  if (!checkpoint) return 'rejected'
  const session = createSession({ checkpoint })
  // Old recordings include the preflight countdown. It never created a fleet entry.
  const [change] = lost(saved, session.snapshot()).filter(
    ({ path }) => path !== 'count' && (checkpoint.flight || path !== 'pending'),
  )
  if (change) return 'changed by loading, ' + describe(change)
  session.state.pause = false
  for (let i = 0; i < 120; i++) session.tick()
  if (!parseCheckpoint(JSON.parse(JSON.stringify(session.snapshot())))) return 'cannot be saved again'
}

function openStorage(saved: Record<string, string>) {
  const problems: string[] = []
  const data = new Map(Object.entries(saved))
  const storage = {
    length: data.size,
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
  const fleet = registry(storage)
  for (const [key, text] of Object.entries(saved)) {
    try {
      const value: unknown = JSON.parse(text)
      if (!record(value)) continue
      if (key.startsWith('apogee-vessel')) {
        const ship = fleet.find(String(value.id))
        const name = `Ship "${String(value.name)}"`
        if (!ship) {
          problems.push(name + ' is missing from the fleet')
          continue
        }
        const before =
          record(value.checkpoint) && record(value.checkpoint.flight) ? value.checkpoint.flight : {}
        const { flight } = ship.checkpoint
        // A parked ship keeps moving. Its identity, design and cargo do not change.
        for (const change of [
          ...lost([value.name, value.history], [ship.name, ship.history]),
          ...lost([before.config, before.samples], [flight.config, flight.samples]),
        ])
          problems.push(`${name} changed, ${describe(change)}`)
        if (fleet.fleet.includes(ship)) {
          const checkpoint = fleet.take(ship.id)
          if (!checkpoint) problems.push(name + ' cannot be boarded')
          else fleet.park(createSession({ checkpoint }))
        }
      } else if (record(value.workshops)) {
        for (const mode of ['career', 'sandbox']) {
          const draft = value.workshops[mode]
          if (!record(draft)) continue
          try {
            const { state } = loadProfile(storage, new URLSearchParams({ mode }))
            const profile = ['blueprints', 'best', 'science', 'medals', 'orbits', 'lab'] as const
            const workshop = ['name', 'config', 'site', 'loose', 'bayFrame'] as const
            const expected = {
              ...Object.fromEntries(profile.map((k) => [k, value[k]])),
              ...Object.fromEntries(workshop.map((k) => [k, draft[k]])),
              pilot: draft.pilot ?? value.pilot,
              workshopView: draft.location,
            }
            const keys = [...profile, ...workshop, 'pilot', 'workshopView'] as const
            const actual = Object.fromEntries(keys.map((k) => [k, state[k]]))
            for (const change of lost(expected, actual))
              problems.push(`The ${mode} workshop changed, ${describe(change)}`)
          } catch (error) {
            problems.push(mode + ' workshop: ' + String(error))
          }
        }
      }
    } catch (error) {
      problems.push(key + ': ' + String(error))
    }
  }
  return problems
}

for (const ref of choose()) {
  console.log(`${git('log', '-1', '--format=%h %cs %s', ref)}`)
  const { missions, storage } = flyRevision(ref)
  const problems = openStorage(storage)
  const broken = new Map<string, number>()
  let count = 0
  for (const { name, entries } of missions) {
    for (const entry of entries) {
      if (entry.label !== 'state') continue
      count++
      let problem
      try {
        problem = openCheckpoint(entry.data)
      } catch (error) {
        problem = String(error)
      }
      if (problem) broken.set(`${name}: ${problem}`, (broken.get(`${name}: ${problem}`) ?? 0) + 1)
    }
  }
  for (const [problem, times] of broken) problems.push(`${problem} (${times} checkpoints)`)
  required(count || null, 'The older revision saved no checkpoints')
  const skipped = missions.filter((mission) => mission.error)
  console.log(
    `  ${count} checkpoints and ${Object.keys(storage).length} stored items, ${problems.length} problems`,
  )
  for (const { name, error } of skipped) console.log(`  This revision could not finish "${name}": ${error}`)
  for (const problem of problems.slice(0, 8)) console.log('  ' + problem)
  if (problems.length) process.exitCode = 1
}
