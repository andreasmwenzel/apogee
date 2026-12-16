import { planets } from '../world/system.ts'
// The relay uses positional tuples for frequent orbit updates and named fields for room events.
export type Orbit = [
  body: number,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  rate: number,
]
interface Score {
  name: string
  scores: number[]
}
export interface Pilot extends Score {
  id: string
  orbit: Orbit | null
  received?: number
}
export interface RelayMessage {
  callsign?: string
  count?: number
  age?: number
  pilot?: Pilot
  score?: Score
}

export function isOrbit(value: unknown): value is Orbit {
  return (
    Array.isArray(value) &&
    value.length === 8 &&
    value.every(Number.isFinite) &&
    Number.isInteger(value[0]) &&
    value[0] >= 0 &&
    value[0] < planets.length
  )
}
function isScore(value: unknown): value is Score {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'scores' in value &&
    Array.isArray(value.scores) &&
    value.scores.every(Number.isFinite)
  )
}
function isPilot(value: unknown): value is Pilot {
  return (
    isScore(value) &&
    'id' in value &&
    typeof value.id === 'string' &&
    'orbit' in value &&
    (value.orbit === null || isOrbit(value.orbit)) &&
    (!('received' in value) || Number.isFinite(value.received))
  )
}
function isMessage(value: unknown): value is RelayMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('callsign' in value || 'count' in value || 'pilot' in value || 'score' in value) &&
    (!('callsign' in value) || typeof value.callsign === 'string') &&
    (!('count' in value) || Number.isInteger(value.count)) &&
    (!('age' in value) || Number.isFinite(value.age)) &&
    (!('pilot' in value) || isPilot(value.pilot)) &&
    (!('score' in value) || isScore(value.score))
  )
}
export function readMessage(json: string) {
  const message: unknown = JSON.parse(json)
  if (!isMessage(message)) throw Error('Invalid fleet message')
  return message
}
