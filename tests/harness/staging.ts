// Does Space always do what the staging panel shows? Try every single move on several vehicles,
// then seeded random sessions of edits, launches, reloads and stage presses. The rules below are
// written independently of src/vehicle/staging.ts. They model what a pilot expects to see.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { isCheckpoint } from '../../src/flight/checkpoint.ts'
import { performanceAt } from '../../src/flight/propulsion.ts'
import { createSession, type Session } from '../../src/flight/session.ts'
import { required } from '../../src/required.ts'
import { complete, design, emptyDesign, parts, type Design } from '../../src/vehicle/parts.ts'
import { compile, compose, parallel, spine } from '../../src/vehicle/assembly.ts'
import { editStaging, sequenceKey, stageHardware, stageSequence } from '../../src/vehicle/staging.ts'
import { insertStage, fit } from '../assembly-helpers.ts'

const { values } = parseArgs({
  options: { seed: { type: 'string', default: '1' }, flights: { type: 'string', default: '2000' } },
})
const seed = Number(values.seed)
const flights = Number(values.flights)
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(flights) || flights < 0)
  throw Error('Usage: npm run harness:staging -- [--seed 1] [--flights 2000]')

type Rows = string[][]
type Move = { insert: number } | { remove: number } | { from: number; to: number; id?: string; join: boolean }

// i3 ignites the third powered stage from the nose, d2 separates everything below the second,
// d0 releases the pod and c1 opens a parachute. A dash is an empty stage.
const parse = (key: string): Rows =>
  key ? key.split('/').map((row) => (row === '-' ? [] : row.split('+'))) : []
const show = (rows: Rows) => rows.map((row) => row.toSorted().join('+') || '-').join('/')
// The game checks a move against the exact order the pilot grabbed.
const sequenceKeyOf = (rows: Rows) => rows.map((row) => row.join('+') || '-').join('/')
const filled = (rows: Rows) => rows.filter((row) => row.length)
const rank = (id: string) => Number(id.slice(1))
const preflight = (config: Design) =>
  parse(sequenceKey(stageSequence({ stages: compile(config), ...stageHardware(config) }, true)))
const pending = (s: Session) => parse(sequenceKey(stageSequence(required(s.state.f))))

function edited(rows: Rows, move: Move, launch: boolean): Rows {
  if ('insert' in move) return rows.toSpliced(move.insert, 0, [])
  if ('remove' in move) return rows.toSpliced(move.remove, 1)
  const ids = move.id ? [move.id] : rows[move.from]
  const next = rows.map((row, i) => ({
    ids: row.filter((id) => !ids.includes(id)),
    // Dragging the last action out closes its stage. Blanks and the launch slot stay.
    keep: !row.length || (launch && i === 0),
  }))
  if (move.join) next[move.to].ids.push(...ids)
  else next.splice(move.to, 0, { ids, keep: false })
  return next.filter((row) => row.keep || row.ids.length).map((row) => row.ids)
}

// The VAB keeps the launch slot first, for engines that can light on the pad.
function locked(rows: Rows, move: Move) {
  if ('insert' in move) return move.insert === 0
  if ('remove' in move) return move.remove === 0
  if (move.from === 0 && !move.id) return true
  return move.to === 0 && !(move.join && (move.id ? [move.id] : rows[move.from]).every((id) => id[0] === 'i'))
}
function refused(rows: Rows, move: Move, config?: Design) {
  counts.refused++
  if (config && locked(rows, move)) return
  if (config && 'to' in move && move.to === 0) {
    const stages = compile(config)
    const exposed = stages.length - Number(parallel(stages[0]))
    if ((move.id ? [move.id] : rows[move.from]).some((id) => rank(id) < exposed)) return
  }
  // With nothing left to fire there is no stage to add a blank beside.
  if (!rows.length) return
  assert.equal(show(edited(rows, move, !!config)), show(rows), 'A valid move was refused')
}

function moves(rows: Rows): Move[] {
  const list: Move[] = []
  for (let to = 0; to <= rows.length; to++) {
    list.push({ insert: to })
    if (rows[to]?.length === 0) list.push({ remove: to })
    for (const [from, row] of rows.entries())
      for (const id of [undefined, ...row])
        for (const join of [false, true]) if (!join || to < rows.length) list.push({ from, to, id, join })
  }
  return list
}

const recovery = fit(
  parts.chute.slice(0, 3).reduce((c, part) => fit(c, part), design()),
  parts.separator[0],
)
const [pod, upperTank, upperEngine, tank, engine] = spine(recovery)
const bare = [parts.pod[0], parts.tank[8], parts.engine[9]].reduce((c, part) => fit(c, part), emptyDesign())
const vehicles: Record<string, Design> = {
  'stock craft': design(),
  'boosters, upper stage and three parachutes': recovery,
  'boosters before the core': design({ ...recovery, airStart: true }),
  'core lit before separation': design({ ...recovery, airStart: true, earlyCore: true }),
  'intact starter stage': fit(bare, parts.chute[3]),
  'single stage with recovery': fit(fit(bare, parts.chute[0]), parts.separator[0]),
  'two small stages': fit(insertStage(bare, parts.tank[17], parts.engine[18]), parts.separator[0]),
  'four powered stages': compose(recovery, [
    pod,
    upperTank,
    upperEngine,
    structuredClone(upperTank),
    structuredClone(upperEngine),
    tank,
    engine,
  ]),
}
for (const [name, config] of Object.entries(vehicles))
  assert.ok(complete(config), name + ' is not a finished vehicle')

// Selene's low gravity lets nearly every engine order leave the pad.
const site = 6
const counts = { edits: 0, refused: 0, flights: 0, grounded: 0, presses: 0 }

function edit(config: Design, move: Move) {
  const rows = preflight(config)
  const result = editStaging(config, { sequence: sequenceKeyOf(rows), ...move })
  if (result === config) {
    refused(rows, move, config)
    return config
  }
  counts.edits++
  const expected = show(edited(rows, move, true))
  assert.equal(show(preflight(result)), expected, 'The VAB shows a different order after the move')
  const reloaded = design(JSON.parse(JSON.stringify(result)))
  assert.equal(show(preflight(reloaded)), expected, 'A saved design reloads with a different order')
  return reloaded
}
function launch(config: Design) {
  const s = createSession()
  const [first, ...rest] = preflight(config)
  if (!s.dispatch({ type: 'launch', value: { site, config } })) {
    const { ratio } = performanceAt(config, s.state.bodies[site])
    assert.ok(ratio <= 1, 'A vehicle with enough thrust cannot launch')
    counts.grounded++
    return
  }
  assert.ok(first.length, 'A vehicle launched with an empty launch stage')
  counts.flights++
  assert.ok(s.state.f, 'Ignition must start the flight immediately')
  // Stay clear of the ground so only staging changes the ship.
  s.state.f.y += 40000
  assert.equal(show(filled(pending(s))), show(filled(rest)), 'The flight starts with a different order')
  return { s, lit: new Set(first.filter((id) => id[0] === 'i').map(rank)) }
}

function reload(s: Session) {
  const checkpoint: unknown = JSON.parse(JSON.stringify(s.snapshot()))
  if (!isCheckpoint(checkpoint)) throw Error('Cannot reload')
  const restored = createSession({ checkpoint })
  assert.equal(show(pending(restored)), show(pending(s)), 'Reloading changed the order')
  return restored
}

function moveInFlight(s: Session, move: Move) {
  const rows = pending(s)
  if (!s.dispatch({ type: 'staging', value: { sequence: sequenceKeyOf(rows), ...move } })) {
    refused(rows, move)
    return
  }
  counts.edits++
  assert.equal(show(pending(s)), show(edited(rows, move, false)), 'The flight shows a different order')
}

// Press Space once, then compare the ship itself with the row the pilot saw.
function press(s: Session, lit: Set<number>) {
  const rows = filled(pending(s))
  const fired = rows.shift()
  const f = required(s.state.f)
  const before = f.capsule ? 0 : f.stages.length
  assert.equal(s.dispatch({ type: 'stage' }), !!fired, 'Space did not match the panel')
  if (!fired) return false
  counts.presses++
  const drops = fired.filter((id) => id[0] === 'd').map(rank)
  const left = Math.min(before, ...drops)
  for (const id of fired) if (id[0] === 'i' && rank(id) <= left) lit.add(rank(id))
  assert.equal(!!f.capsule, left === 0, 'The pod separated at the wrong time')
  if (left) assert.equal(f.stages.length, left, 'The wrong stages left')
  // Hardware that left takes its remaining commands with it.
  const remaining = rows.map((row) =>
    row.filter((id) => id[0] === 'c' || (id[0] === 'i' ? rank(id) <= left : rank(id) < left)),
  )
  assert.equal(show(filled(pending(s))), show(filled(remaining)), 'The wrong commands remain')
  for (const { index, deployed } of f.chutes)
    assert.equal(
      deployed,
      !pending(s)
        .flat()
        .includes('c' + index),
      'Parachute and panel disagree',
    )
  if (f.capsule) return true
  // Lit, exposed engines burn. Every other tank keeps its fuel.
  if (!f.throttle) s.dispatch({ type: 'throttle', value: 1 })
  const fuel = f.stages.map((stage) => stage.fuel)
  s.tick()
  for (const [i, stage] of f.stages.entries()) {
    const exposed = i === 0 || (i === 1 && parallel(f.stages[0]))
    const burns = exposed && lit.has(f.stages.length - i)
    if (burns) assert.ok(stage.fuel < fuel[i], stage.name + ' did not ignite')
    else assert.equal(stage.fuel, fuel[i], stage.name + ' changed fuel while idle')
  }
  return true
}

const failures = new Map<string, { count: number; example: string }>()
function attempt(steps: string[], run: () => void) {
  try {
    run()
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error)
    const detail =
      error instanceof assert.AssertionError
        ? `\n    expected ${String(error.expected)}\n    actual   ${String(error.actual)}`
        : ''
    const found = failures.get(message) ?? { count: 0, example: steps.join('\n    ') + detail }
    found.count++
    failures.set(message, found)
  }
}
function flyOut(flight: ReturnType<typeof launch>, steps: string[]) {
  if (!flight) return
  for (let { s, lit } = flight; ; s = reload(s)) {
    steps.push('Space with ' + show(pending(s)))
    if (!press(s, lit)) return
  }
}

for (const [name, config] of Object.entries(vehicles)) {
  for (const move of moves(preflight(config))) {
    const steps = [name, `VAB ${show(preflight(config))} ${JSON.stringify(move)}`]
    attempt(steps, () => flyOut(launch(edit(config, move)), steps))
  }
  const start = launch(config)
  assert.ok(start, name + ' must launch before edits')
  for (const move of moves(pending(start.s))) {
    const steps = [name, `Flight ${show(pending(start.s))} ${JSON.stringify(move)}`]
    attempt(steps, () => {
      const s = reload(start.s)
      moveInFlight(s, move)
      flyOut({ s, lit: new Set(start.lit) }, steps)
    })
  }
}

// Mulberry32 keeps a failing session reproducible from its seed.
let randomState = seed
function random() {
  randomState = (randomState + 0x6d2b79f5) | 0
  let t = Math.imul(randomState ^ (randomState >>> 15), 1 | randomState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]
for (let i = 0; i < flights; i++) {
  const [name, original] = pick(Object.entries(vehicles))
  const steps = [`Session ${i} of --seed ${seed}: ${name}`]
  attempt(steps, () => {
    let config = original
    for (let n = Math.floor(random() * 6); n > 0; n--) {
      const move = pick(moves(preflight(config)))
      steps.push(`VAB ${show(preflight(config))} ${JSON.stringify(move)}`)
      config = edit(config, move)
    }
    const flight = launch(config)
    if (!flight) return
    let { s } = flight
    for (;;) {
      if (random() < 0.4) s = reload(s)
      while (random() < 0.4) {
        const move = pick(moves(pending(s)))
        steps.push(`Flight ${show(pending(s))} ${JSON.stringify(move)}`)
        moveInFlight(s, move)
      }
      steps.push('Space with ' + show(pending(s)))
      if (!press(s, flight.lit)) return
    }
  })
}

console.log(
  `${counts.edits} edits, ${counts.refused} refused moves, ${counts.flights} flights, ` +
    `${counts.presses} stage presses, ${counts.grounded} vehicles too weak to launch`,
)
for (const [message, { count, example }] of failures) console.log(`${count}x ${message}\n    ${example}`)
assert.ok(counts.flights && counts.presses, 'No staging coverage')
if (failures.size) process.exitCode = 1
else console.log('Every stage press matched the panel')
