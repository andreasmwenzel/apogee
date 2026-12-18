import type { Released } from './separation.ts'
import type { Design } from '../vehicle/parts.ts'
import { validImpactSettings, type ImpactSettings } from './impact-settings.ts'
import * as v from 'valibot'
import { compileStructure } from './structure.ts'
import type { Checkpoint } from './session-state.ts'
import type { Maneuver } from './sim.ts'
import { planets } from '../world/system.ts'
import { parts } from '../vehicle/catalog.ts'

// Only numeric IDs cross the storage boundary. Live body references are rebuilt by the session.
const number = v.pipe(v.number(), v.finite())
const integer = v.pipe(number, v.integer())
const flag = v.boolean()
const text = v.string()
const maybeNumber = v.optional(number)
const maybeFlag = v.optional(flag)
const body = v.pipe(integer, v.minValue(0), v.maxValue(planets.length - 1))
const vector = { x: number, y: number, z: number }
const order = v.optional(v.array(v.array(text)))
const mount = { index: integer, angle: number, at: number }
const partKey = v.pipe(text, v.regex(/^\d+-\d+-\d+$/))
const nonnegative = v.pipe(number, v.minValue(0))
const fitting = {
  onRadial: maybeFlag,
  radialCopy: maybeNumber,
  tankId: maybeNumber,
  fills: v.optional(v.pipe(v.array(v.pipe(integer, v.minValue(0), v.maxValue(100))), v.maxLength(4))),
  ids: v.optional(v.array(partKey)),
  index: integer,
  copies: v.pipe(integer, v.minValue(1), v.maxValue(4)),
  separator: maybeNumber,
  engine: v.optional(v.nullable(integer)),
}
const side = v.union([
  v.object({ ...fitting, ...mount, slot: v.picklist(['boost', 'tank', 'fins', 'utility']) }),
  v.object({ ...fitting, slot: v.literal('chute'), group: maybeNumber, offset: maybeNumber }),
])
const node = v.object({
  tankId: maybeNumber,
  fills: v.optional(v.pipe(v.array(v.pipe(integer, v.minValue(0), v.maxValue(100))), v.maxLength(4))),
  slot: v.picklist(['pod', 'tank', 'engine']),
  index: integer,
  sides: v.array(side),
  separator: maybeNumber,
  split: maybeFlag,
})
const design = v.object({
  pipes: v.optional(v.array(v.object({ from: integer, to: integer }))),
  pod: v.nullable(integer),
  tank: v.nullable(integer),
  engine: v.nullable(integer),
  upper: v.nullable(v.object({ tank: integer, engine: integer })),
  boost: integer,
  fins: integer,
  paint: integer,
  mounts: v.array(v.object(mount)),
  nodes: v.optional(v.array(node)),
  fill: maybeNumber,
  airStart: maybeFlag,
  earlyCore: maybeFlag,
  joints: maybeFlag,
  stageOrder: order,
})
const jet = v.object({
  angle: maybeNumber,
  ...vector,
  id: text,
  index: v.pipe(
    integer,
    v.check((i) => parts.utility[i]?.shape === 'rcs'),
  ),
  fuel: number,
})
const stage = v.object({
  tanks: v.optional(
    v.array(v.object({ id: integer, full: nonnegative, fuel: nonnegative, outlets: v.array(integer) })),
  ),
  name: text,
  dry: number,
  fuel: number,
  full: number,
  force: number,
  isp: number,
  seaIsp: maybeNumber,
  node: maybeNumber,
  part: v.optional(text),
  separator: v.optional(v.nullable(text)),
  airStart: maybeFlag,
  early: maybeFlag,
  split: maybeFlag,
  armed: maybeFlag,
  waiting: maybeFlag,
  copies: maybeNumber,
  lift: maybeNumber,
  extraArea: maybeNumber,
  radiators: maybeNumber,
  length: maybeNumber,
  rcs: v.optional(v.array(jet)),
})
const chute = v.object({
  index: v.pipe(integer, v.minValue(0), v.maxValue(parts.chute.length - 1)),
  copies: integer,
  offset: number,
  group: number,
  deployed: flag,
  open: number,
  torn: flag,
})
const maneuver: v.GenericSchema<unknown, Maneuver> = v.lazy(() =>
  v.object({
    at: number,
    prograde: number,
    radial: number,
    normal: number,
    armed: maybeFlag,
    tracking: maybeFlag,
    next: v.optional(maneuver),
  }),
)
const walk = v.object({
  x: number,
  z: number,
  propellant: maybeNumber,
  rcs: maybeFlag,
  fuel: maybeNumber,
  pace: maybeNumber,
  moved: maybeFlag,
  heading: maybeNumber,
  bearing: maybeNumber,
  jump: v.optional(
    v.object({ vx: number, vz: number, velocity: number, height: number, jet: v.optional(v.object(vector)) }),
  ),
})
const legs = v.object({
  shear: nonnegative,
  left: number,
  right: number,
  first: text,
  peak: number,
  absorbed: number,
  residual: number,
  rest: number,
  travel: number,
})
const landing = v.object({
  axis: v.object(vector),
  stance: v.object({ height: number, offset: number, halfWidth: v.pipe(number, v.minValue(0.1)) }),
  body: v.object({
    x: number,
    y: number,
    vx: number,
    vy: number,
    angle: number,
    spin: number,
    mass: v.pipe(number, v.minValue(1)),
    inertia: v.pipe(number, v.minValue(1)),
  }),
  legs,
  grip: number,
  speed: number,
  vertical: number,
  time: number,
})
const impact = v.object({
  legs: v.optional(legs),
  outcome: v.optional(text),
  body: v.optional(body),
  t: maybeNumber,
  speed: number,
  vertical: maybeNumber,
  damage: v.optional(v.array(v.object({ name: text, copies: number, reason: text, speed: number }))),
  suspension: v.optional(
    v.object({ compression: number, absorbed: number, residual: number, bottomed: flag }),
  ),
})
const wreck = v.object({
  coast: v.optional(v.object({ body, ...vector, vx: number, vy: number, vz: number })),
  time: number,
  ground: flag,
  pitch: number,
  yaw: number,
  bank: number,
  air: nonnegative,
  height: nonnegative,
  duration: nonnegative,
  crush: v.optional(
    v.pipe(v.array(v.object({ time: nonnegative, distance: nonnegative })), v.minLength(1), v.maxLength(129)),
  ),
  pieces: v.pipe(
    v.array(
      v.object({
        nodes: v.pipe(v.array(node), v.minLength(1), v.maxLength(128)),
        center: number,
        height: v.pipe(number, v.minValue(0.01)),
        radius: v.pipe(number, v.minValue(0.01)),
        destroy: nonnegative,
      }),
    ),
    v.maxLength(128),
  ),
})
const released = v.object({
  nodes: v.optional(v.pipe(v.array(node), v.minLength(1), v.maxLength(128))),
  impact: nonnegative,
  rank: v.pipe(integer, v.minValue(1)),
  side: maybeNumber,
  anchor: v.object(vector),
  length: nonnegative,
  radius: nonnegative,
  ...vector,
  vx: number,
  vy: number,
  vz: number,
  pitch: number,
  yaw: number,
  bank: number,
  rate: number,
  yawRate: number,
  rollRate: number,
  mass: v.pipe(number, v.minValue(0.001)),
  fuel: nonnegative,
  force: nonnegative,
  isp: nonnegative,
  seaIsp: maybeNumber,
  age: nonnegative,
  temperature: v.optional(nonnegative),
  hit: maybeNumber,
  groundHit: maybeFlag,
})
const flight = v.object({
  impacts: v.optional(v.custom<ImpactSettings>(validImpactSettings)),
  released: v.optional(v.pipe(v.array(released), v.maxLength(128))),
  wreck: v.optional(wreck),
  ...vector,
  vx: number,
  vy: number,
  vz: number,
  body,
  origin: body,
  config: design,
  stages: v.array(stage),
  podMass: number,
  stageOrder: order,
  podSeparator: maybeFlag,
  parachute: maybeFlag,
  chutes: v.optional(v.array(chute)),
  chuteDeployed: maybeFlag,
  temperature: number,
  peakHeat: number,
  heatFlux: number,
  peakG: number,
  stress: number,
  load: number,
  visited: v.array(body),
  samples: v.array(body),
  t: number,
  yaw: number,
  bank: number,
  pitch: number,
  rate: number,
  throttle: number,
  q: number,
  drag: number,
  gLoad: number,
  peak: number,
  topSpeed: number,
  phase: text,
  event: text,
  orbit: flag,
  meeting: v.optional(text),
  solarSample: maybeNumber,
  solarBody: maybeNumber,
  irradiance: maybeNumber,
  end: v.optional(text),
  thrust: maybeNumber,
  wheelCharge: maybeNumber,
  yawRate: maybeNumber,
  rollRate: maybeNumber,
  wheels: maybeFlag,
  rcs: maybeFlag,
  jets: v.optional(v.record(text, v.tuple([number, number, number]))),
  chute: maybeNumber,
  gear: maybeFlag,
  landed: maybeFlag,
  achieved: maybeFlag,
  touchdown: v.optional(impact),
  landing: v.optional(landing),
  gearBroken: maybeFlag,
  hull: v.optional(design),
  finState: v.optional(
    v.record(
      partKey,
      v.object({
        temperature: nonnegative,
        bend: v.pipe(number, v.minValue(0), v.maxValue(0.65)),
        rate: number,
        damage: v.pipe(number, v.minValue(0), v.ltValue(1)),
      }),
    ),
  ),
  finLosses: v.optional(
    v.array(
      v.object({
        id: partKey,
        time: nonnegative,
        temperature: nonnegative,
        mass: nonnegative,
        ...vector,
        vx: number,
        vy: number,
        vz: number,
      }),
    ),
  ),
  stageLocked: maybeFlag,
  chuteOffset: maybeNumber,
  chuteTorn: maybeFlag,
  chuteArmed: maybeFlag,
  survey: v.optional(v.object({ x: number, z: number, material: text, site: number, score: number })),
  node: v.optional(maneuver),
  manualBurn: v.optional(v.object({ ...vector, at: number, next: v.optional(maneuver) })),
  testFlight: v.optional(
    v.object({
      terraPeak: maybeNumber,
      number: maybeNumber,
      earned: v.array(text),
      previous: maybeNumber,
      separations: v.array(v.object({ fuel: number, full: number, t: maybeNumber, name: v.optional(text) })),
    }),
  ),
  walk: v.optional(walk),
  eva: maybeFlag,
  docked: maybeFlag,
  dock: v.optional(
    v.object({
      offset: v.optional(v.object({ ...vector, a: number })),
    }),
  ),
  align: maybeFlag,
  hold: v.optional(v.nullable(text)),
  shield: maybeNumber,
  stationFuel: maybeNumber,
  findings: v.optional(v.array(text)),
  fieldSamples: maybeNumber,
  capsule: maybeFlag,
  fieldTrip: maybeFlag,
})

const checkpoint = v.object({
  mode: v.optional(v.picklist(['standard', 'sandbox', 'debug'])),
  impacts: v.optional(v.custom<ImpactSettings>(validImpactSettings)),
  version: v.literal(1),
  epoch: number,
  offset: number,
  tick: integer,
  pause: flag,
  warp: number,
  steer: number,
  trim: number,
  lift: maybeNumber,
  slide: maybeNumber,
  heave: maybeNumber,
  surge: maybeNumber,
  yaw: number,
  bank: number,
  flight: v.nullable(flight),
}) satisfies v.GenericSchema<unknown, Checkpoint>

function invalidPieces(pieces: v.InferOutput<typeof released>[]) {
  return pieces.some(
    (p) =>
      p.nodes?.some((n) => !parts[n.slot][n.index] || n.sides.some((m) => !parts[m.slot][m.index])) ||
      p.mass <= p.fuel ||
      p.radius <= 0 ||
      p.length <= 0 ||
      (p.force > 0 && p.isp <= 0),
  )
}

const debrisSave = v.object({
  next: v.pipe(integer, v.minValue(1)),
  groups: v.array(
    v.object({
      body,
      t: number,
      design,
      debug: flag,
      impacts: v.optional(v.custom<ImpactSettings>(validImpactSettings)),
      released: v.array(
        v.object({ ...released.entries, debug: maybeFlag, serial: v.pipe(integer, v.minValue(1)) }),
      ),
    }),
  ),
}) satisfies v.GenericSchema<unknown, DebrisSave>
export interface DebrisSave {
  next: number
  groups: {
    body: number
    t: number
    design: Design
    debug: boolean
    impacts?: ImpactSettings
    released: Released[]
  }[]
}
export function isDebrisSave(value: unknown): value is DebrisSave {
  if (!v.is(debrisSave, value)) return false
  const seen = new Set<number>()
  for (const group of value.groups) {
    if (invalidPieces(group.released)) return false
    for (const p of group.released) {
      if (p.serial >= value.next || seen.has(p.serial)) return false
      seen.add(p.serial)
    }
  }
  return true
}

export function isCheckpoint(input: unknown): input is Checkpoint {
  if (!v.is(checkpoint, input)) return false
  const f = input.flight
  if (!f) return true
  if (f.landing && (!f.gear || f.gearBroken || f.landed || f.end || f.capsule || f.docked || f.eva))
    return false
  if (
    f.stages.some(
      (s) =>
        s.fuel < 0 ||
        s.fuel > s.full ||
        (s.tanks &&
          (s.tanks.some((t) => t.fuel < 0 || t.fuel > t.full) ||
            Math.abs(s.tanks.reduce((sum, t) => sum + t.fuel, 0) - s.fuel) > 1e-6)) ||
        s.dry < 0 ||
        s.rcs?.some((b) => {
          const block = parts.utility[b.index]
          return block.shape !== 'rcs' || b.fuel < 0 || b.fuel > block.capacity
        }),
    )
  )
    return false
  if (
    (f.released && invalidPieces(f.released)) ||
    f.wreck?.pieces.some((p) =>
      p.nodes.some((n) => !parts[n.slot][n.index] || n.sides.some((m) => !parts[m.slot][m.index])),
    )
  )
    return false
  if (f.config.nodes?.some((n) => n.sides.some((m) => m.ids))) return false
  try {
    const current = compileStructure(f.hull ?? f.config, f.capsule ? 0 : f.stages.length)
    // Legacy saves have no individual history, but restore still needs valid geometry.
    if (!f.finState && !f.finLosses && !f.hull?.nodes?.some((n) => n.sides.some((m) => m.ids))) return true
    const active = new Set(current.fins.map((p) => p.id))
    if (
      Object.keys(f.finState ?? {}).length !== active.size ||
      Object.keys(f.finState ?? {}).some((id) => !active.has(id))
    )
      return false
    const original = new Set(compileStructure(f.config, Infinity).fins.map((p) => p.id))
    for (const id of active) if (!original.has(id)) return false
    const lost = new Set<string>()
    for (const item of f.finLosses ?? []) {
      if (!original.has(item.id) || current.ids.has(item.id) || lost.has(item.id) || item.time > f.t)
        return false
      lost.add(item.id)
    }
    return true
  } catch {
    return false
  }
}
export function parseCheckpoint(input: unknown) {
  return isCheckpoint(input) ? input : undefined
}
