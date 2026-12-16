import type { Checkpoint } from '../flight/session-state.ts'
import * as v from 'valibot'
import { isCheckpoint } from '../flight/checkpoint.ts'
import { launchDesign, type Design } from '../vehicle/parts.ts'

const text = v.string()
const flag = v.boolean()
const num = v.pipe(v.number(), v.finite())
const sample = v.tuple([num, num, num, num, num])
const vector = v.tuple([num, num, num, num, num, num])
const world = v.object({ id: text, name: text, owner: text, time: num, shared: flag })
const save = v.object({ id: text, name: text, time: num })
const pilot = v.object({ id: text, name: text, launch: flag, online: flag })
const ship = v.object({
  id: text,
  name: text,
  pilot: v.nullable(text),
  crew: text,
  status: text,
  body: num,
  coasting: flag,
  fuel: num,
  capacity: num,
  vector,
})
const room = v.object({
  ...world.entries,
  rate: num,
  effective: num,
  paused: flag,
  hosting: flag,
  invite: v.optional(text),
  capacity: num,
  pilots: v.array(pilot),
  ships: v.array(ship),
  saves: v.array(save),
  checkpoint: v.optional(v.custom<Checkpoint>(isCheckpoint)),
  request: v.optional(text),
})
const flight = v.object({
  id: text,
  name: text,
  world: text,
  launch: num,
  real: num,
  source: v.optional(text),
  fork: v.optional(num),
  status: text,
  target: v.nullable(num),
  samples: v.array(sample),
})
export const packet = v.variant('type', [
  v.object({ type: v.literal('lobby'), me: text, name: text, worlds: v.array(world) }),
  v.object({ type: v.literal('room'), room }),
  v.object({ type: v.literal('atlas'), flights: v.array(flight), cursor: num }),
  v.object({ type: v.literal('blueprint'), name: text, config: v.custom<Design>((x) => !!launchDesign(x)) }),
  v.object({ type: v.literal('restore'), key: text }),
  v.object({ type: v.literal('error'), message: text }),
])
export const speeds = [1, 5, 25, 100, 1000, 100000, 1000000]
export type Sample = v.InferOutput<typeof sample>
export type World = v.InferOutput<typeof world>
export type Ship = v.InferOutput<typeof ship>
export type Room = v.InferOutput<typeof room>
export type Snapshot = v.InferOutput<typeof save>
export type AtlasFlight = v.InferOutput<typeof flight>
export type Packet = v.InferOutput<typeof packet>
export const storedShip = v.object({
  id: text,
  name: text,
  crew: text,
  pilot: v.nullable(text),
  real: num,
  source: v.optional(text),
  fork: v.optional(num),
  target: v.nullable(num),
  status: text,
  samples: v.array(sample),
  checkpoint: v.custom<Checkpoint>(isCheckpoint),
})
export type StoredShip = v.InferOutput<typeof storedShip>
