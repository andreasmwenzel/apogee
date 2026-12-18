import { debrisSource } from '../cooperative/debris-view.ts'
import type { Released } from '../flight/separation.ts'
import type { Vector3Like } from 'three'
import type { Body } from '../world/system.ts'
import type { Flight, OrbitalState } from '../flight/sim.ts'
import type { VesselMode } from '../fleet/registry.ts'
import { required } from '../required.ts'
// Map traffic uses the same metres, epoch and two-body propagator as flight.
// pe and ap are distances from the parent centre in parent radii. Angles
// are degrees. phase is the initial fraction of an orbit since periapsis.
import { coast, orbitGeometry, period } from '../flight/maneuvers.ts'
import { station } from '../flight/docking.ts'
import { rad, tau, measure } from '../flight/sim.ts'

export type MapKey = string | number
export type TrafficKind = 'probe' | 'asteroid' | 'ship' | 'relay' | 'station' | 'pilot' | 'debris'
interface Definition {
  id: string
  name: string
  parent: string
  kind: Exclude<TrafficKind, 'pilot'>
  pe: number
  ap?: number
  node?: number
  tilt?: number
  phase?: number
}
interface Track {
  id: string
  name: string
  b: Body
  kind: TrafficKind
  vertices: (Vector3Like | null)[]
  mode?: VesselMode
  owned?: boolean
  rate?: number
  duration?: number
}
export interface Traffic extends Track {
  at(time: number): OrbitalState
}
export interface OwnedTraffic extends Traffic {
  number: number
  owned: true
  mode: VesselMode
  at(time: number): Flight
}
export interface MapObject extends Track {
  state: OrbitalState
}
export interface MapState {
  bodies: Body[]
  selected: number
  f?: Flight | null
  name?: string
  groundTime?: number
  grid?: boolean
  showStars?: boolean
  objectId?: string | null
  showTraffic?: boolean
  showDebris?: boolean
  mapDebris?: Released[]
  editingNode?: boolean
  owned?: OwnedTraffic[]
  fleet?: { peers: Traffic[] }
  traffic?: Traffic[]
}
export const sandbox: Definition[] = [
  {
    id: 'wayfarer',
    name: 'Wayfarer',
    kind: 'probe',
    parent: 'Sol',
    pe: 175,
    ap: 340,
    tilt: 14,
    node: 206,
    phase: 0.11,
  },
  {
    id: 'tethys',
    name: 'Tethys',
    kind: 'asteroid',
    parent: 'Sol',
    pe: 262,
    ap: 591,
    tilt: 22,
    node: 34,
    phase: 0.56,
  },
  {
    id: 'osprey',
    name: 'Osprey',
    kind: 'ship',
    parent: 'Terra',
    pe: 1.17,
    ap: 1.55,
    tilt: 26,
    node: 114,
    phase: 0.18,
  },
  {
    id: 'swift',
    name: 'Swift',
    kind: 'probe',
    parent: 'Terra',
    pe: 1.45,
    ap: 1.61,
    tilt: 78,
    node: 55,
    phase: 0.65,
  },
  ...[0, 1, 2].map<Definition>((i) => ({
    id: 'relay-' + i,
    name: 'Beacon ' + (i + 1),
    kind: 'relay',
    parent: 'Terra',
    pe: 4.65,
    tilt: 18,
    node: 8,
    phase: i / 3,
  })),
  { id: 'cairn', name: 'Cairn', kind: 'station', parent: 'Selene', pe: 1.36, node: 80, tilt: 11 },
  {
    id: 'survey',
    name: 'Lumen',
    kind: 'probe',
    parent: 'Selene',
    pe: 1.25,
    ap: 2.75,
    tilt: 81,
    node: 125,
    phase: 0.4,
  },
  { id: 'obsidian', name: 'Obsidian', kind: 'relay', parent: 'Ember', pe: 2.35, tilt: 32, node: 220 },
  {
    id: 'boreal',
    name: 'Boreal',
    kind: 'ship',
    parent: 'Frost',
    pe: 1.73,
    ap: 3.1,
    tilt: 39,
    node: 70,
    phase: 0.7,
  },
  {
    id: 'daybreak',
    name: 'Daybreak',
    kind: 'probe',
    parent: 'Vesper',
    pe: 2.2,
    ap: 4.3,
    tilt: 49,
    node: 150,
  },
  { id: 'haven', name: 'Haven', kind: 'station', parent: 'Ares', pe: 1.41, node: 115, tilt: 5 },
  {
    id: 'strider',
    name: 'Strider',
    kind: 'ship',
    parent: 'Ares',
    pe: 1.25,
    ap: 4.6,
    tilt: 38,
    node: 242,
    phase: 0.3,
  },
  {
    id: 'zephyr-watch',
    name: 'Shepherd',
    kind: 'probe',
    parent: 'Zephyr',
    pe: 1.7,
    ap: 3.4,
    tilt: 36,
    node: 25,
  },
  { id: 'echo-relay', name: 'Farpoint', kind: 'relay', parent: 'Echo', pe: 2.15, node: 63 },
  {
    id: 'polaris',
    name: 'Polaris',
    kind: 'probe',
    parent: 'Nix',
    pe: 1.35,
    ap: 3.5,
    tilt: 68,
    node: 82,
    phase: 0.22,
  },
]

function initialOrbit(b: Body, definition: Definition) {
  const { pe, ap = pe, node = 0, tilt = 0, phase = 0 } = definition
  if (
    ![pe, ap, node, tilt, phase].every(Number.isFinite) ||
    pe <= 1 + b.H / b.R ||
    ap < pe ||
    ap * b.R >= (b.soi ?? Infinity)
  )
    throw RangeError('Invalid orbit around ' + b.name + ' for ' + definition.id)
  const r = pe * b.R,
    speed = Math.sqrt(b.mu * (2 / r - 2 / (r + ap * b.R)))
  const a = node * rad,
    i = tilt * rad
  return {
    b,
    x: r * Math.sin(a),
    y: r * Math.cos(a),
    z: 0,
    vx: speed * Math.cos(a) * Math.cos(i),
    vy: -speed * Math.sin(a) * Math.cos(i),
    vz: -speed * Math.sin(i),
  }
}

export function createTraffic(bodies: Body[], definitions = sandbox) {
  // Meridian is also a real docking destination. Its phase and altitude
  // come from the rendezvous model, even when planetary scale changes.
  const entries = [
    { id: 'meridian', name: 'Meridian', kind: 'station', parent: 'Terra', phase: 0 } as const,
    ...definitions,
  ]
  const ids = new Set(['active'])
  return entries.map((entry) => {
    const { id, name, kind, parent, phase = 0 } = entry
    const b = bodies.find((b) => b.name === parent)
    if (
      !b ||
      !name ||
      typeof id !== 'string' ||
      !['relay', 'station', 'ship', 'probe', 'asteroid'].includes(kind) ||
      !/^[a-z][a-z0-9-]*$/.test(id) ||
      ids.has(id)
    )
      throw Error('Invalid map object ' + id)
    ids.add(id)
    const seed = 'pe' in entry ? initialOrbit(b, entry) : { b, ...station({ b }, 0), z: 0, vz: 0 }
    const duration = period(seed)
    const path = required(orbitGeometry(seed), 'Invalid traffic orbit')
    const vertices = Array.from({ length: 193 }, (_, j) => path.point((tau * j) / 192))
    return {
      id,
      name,
      kind,
      b,
      vertices,
      duration,
      at: (t: number) => coast(seed, (t % duration) + phase * duration),
    }
  })
}

function activeShip(f: Flight, name?: string): MapObject {
  return { id: 'active', kind: 'ship', name: name ?? 'Active vehicle', b: f.b, state: f, vertices: [] }
}

// Room IDs survive corrections. Solo objects retain identity as older pieces expire.
const localIds = new WeakMap<Released, number>()
let nextId = 1
function fragmentId(p: Released) {
  const remote = debrisSource(p)
  if (remote) return 'debris-' + remote.id
  if (!localIds.has(p)) localIds.set(p, nextId++)
  return 'debris-' + localIds.get(p)
}

function fragment(f: Flight, p: Released, selected?: string | null): MapObject {
  const id = fragmentId(p)
  const state = { b: f.b, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz }
  const curve = id === selected ? orbitGeometry(state) : null
  const vertices = curve ? Array.from({ length: 193 }, (_, j) => curve.point((tau * j) / 192)) : []
  return { id, kind: 'debris', name: 'Debris ' + id.slice(7), state, b: f.b, vertices }
}

// Keep the same priority as mapObjects. Selecting a target only needs its parent.
export function mapTarget(s: MapState, id: MapKey) {
  if (typeof id !== 'string') return
  if (id === 'active' && s.f) return activeShip(s.f, s.name)
  if (s.showDebris && s.f && id.startsWith('debris-')) {
    const p = (s.mapDebris ?? s.f.released ?? []).find((p) => p.hit == null && fragmentId(p) === id)
    return p && fragment(s.f, p)
  }
  const matches = (o: Traffic) => o.id === id
  return s.owned?.find(matches) ?? s.fleet?.peers.find(matches) ?? s.traffic?.find(matches)
}

function sample(track: Traffic, t: number): MapObject {
  return { ...track, state: track.at(t) }
}

export function selectedObject(s: MapState, t: number) {
  if (!s.objectId) return
  const target = mapTarget(s, s.objectId)
  return target && 'at' in target ? sample(target, t) : target
}

export function mapObjects(s: MapState, t: number) {
  const traffic = [...(s.owned ?? []), ...(s.fleet?.peers ?? []), ...(s.traffic ?? [])]
  const objects = traffic.map((object) => sample(object, t))
  if (s.f) objects.unshift(activeShip(s.f, s.name))
  if (s.showDebris && s.f)
    for (const p of s.mapDebris ?? s.f.released ?? [])
      if (p.hit == null) objects.push(fragment(s.f, p, s.objectId))
  return objects
}

export function orbitReadout(object: MapObject) {
  const m = measure(object.state)
  return { ...m, duration: Number.isFinite(m.ap) && m.pe >= 0 ? period(object.state, m) : null }
}
