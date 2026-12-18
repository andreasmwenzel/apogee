import { record, integer, list } from '../../../src/validation.ts'
import { readFileSync, writeFileSync } from 'node:fs'
import { Prediction } from '../../../src/cooperative/prediction.ts'
import { required } from '../../../src/required.ts'
import { profiles, replay, scenario, scenarios } from './network.ts'

const [file, kind, profile = 'interrupted', seed = '42'] = process.argv.slice(2)
if (!file) throw Error('Supply a trace file and optionally a scenario, profile and integer seed')
type Event = Parameters<typeof replay>[1]
if (kind) {
  const events: Event[] = []
  const test = required(scenarios.find((k) => k === kind))
  const link = required(profiles.find((p) => p.name === profile))
  if (!Number.isSafeInteger(Number(seed))) throw Error('Invalid seed')
  try {
    scenario(test, link, Number(seed), events)
  } finally {
    writeFileSync(file, JSON.stringify(events), { flag: 'wx' })
  }
}
function valid(e: unknown): e is Event {
  if (!record(e)) return false
  if ('advance' in e) return integer(e.advance) && e.advance >= 0
  if ('input' in e) return integer(e.input) && typeof e.type === 'string'
  return typeof e.packet === 'string'
}
const events: unknown = JSON.parse(readFileSync(file, 'utf8'))
if (!list(events) || !events.every(valid)) throw Error('Invalid prediction trace')
const player = new Prediction()
for (const event of events) replay(player, event)
console.log(
  JSON.stringify({
    events: events.length,
    tick: player.tick,
    pending: player.outstanding,
    state: player.session.snapshot(),
  }),
)
