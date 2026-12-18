import { coastPumps } from '../flight/pump.ts'
import { cloneSupply, plumbed } from '../flight/pipe-flow.ts'
import { localKey } from '../app/storage.ts'
import type { FlightEvent, Session } from '../flight/session.ts'
import type { Flight } from '../flight/sim.ts'
import type { Body } from '../world/system.ts'
import type { OwnedTraffic } from '../map/sandbox.ts'
import { required } from '../required.ts'
import { canExchange, pump } from './rendezvous.ts'
import { coast, orbitGeometry, period } from '../flight/maneuvers.ts'
import { measure, stableOrbit, step, tau } from '../flight/sim.ts'
import { rotate, rotateLanded } from '../flight/rotation.ts'
import { dockedTick } from '../flight/docking.ts'
import { createSession } from '../flight/session.ts'
import { isCheckpoint } from '../flight/checkpoint.ts'
import { restoreFlight, type Checkpoint } from '../flight/session-state.ts'

export type Registry = ReturnType<typeof registry>
const archiveModes = ['lost', 'recovered', 'retired'] as const
export type ArchiveMode = (typeof archiveModes)[number]
export function isArchived(mode: string): mode is ArchiveMode {
  return archiveModes.some((value) => mode === value)
}
export type VesselMode = ReturnType<typeof vesselMode> | ArchiveMode
type VesselCheckpoint = Checkpoint & { flight: NonNullable<Checkpoint['flight']> }
interface LogEntry {
  t: number
  body: number
  text: string
  checkpoint?: VesselCheckpoint
}
export interface Vessel {
  id: string
  number: number
  name: string
  mode: VesselMode
  savedAt: number
  updated: number
  history: LogEntry[]
  checkpoint: VesselCheckpoint
}
// A new launch has an ID and log before the first flight checkpoint is written.
type ActiveVessel = Pick<Vessel, 'id' | 'name' | 'number' | 'history'> & { mode?: VesselMode }
type LogEvent = Pick<FlightEvent, 'type' | 'message' | 'speed' | 'leg' | 'target' | 'result'>
type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>
const integrated = new Set(['transit', 'ballistic'])
const moving = new Set(['surface', 'coast', 'docked'])
function isVesselCheckpoint(value: unknown): value is VesselCheckpoint {
  return isCheckpoint(value) && value.flight !== null
}
function flightSnapshot(session: Session): VesselCheckpoint {
  const snapshot = session.snapshot()
  const flight = required(snapshot.flight, 'Cannot save an empty flight')
  return { ...snapshot, flight }
}

function isLogEntry(value: unknown): value is LogEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    't' in value &&
    Number.isFinite(value.t) &&
    'body' in value &&
    Number.isInteger(value.body) &&
    'text' in value &&
    typeof value.text === 'string' &&
    (!('checkpoint' in value) || isVesselCheckpoint(value.checkpoint))
  )
}
function isMode(value: unknown): value is VesselMode {
  return (
    typeof value === 'string' &&
    (moving.has(value) ||
      isArchived(value) ||
      integrated.has(value) ||
      value === 'suspended' ||
      value === 'impact')
  )
}
function isVessel(value: unknown): value is Vessel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'number' in value &&
    Number.isFinite(value.number) &&
    'savedAt' in value &&
    Number.isFinite(value.savedAt) &&
    'updated' in value &&
    Number.isFinite(value.updated) &&
    'mode' in value &&
    isMode(value.mode) &&
    'checkpoint' in value &&
    isVesselCheckpoint(value.checkpoint) &&
    'history' in value &&
    Array.isArray(value.history) &&
    value.history.every(isLogEntry)
  )
}
export function parseVessel(json: string): Vessel | undefined {
  try {
    const value: unknown = JSON.parse(json)
    if (isVessel(value)) return value
  } catch {
    // A corrupt record must not prevent loading other missions.
  }
}
export function vesselMode(f: Flight) {
  if (f.end) return 'lost'
  if (f.landed) return 'surface'
  if (f.docked) return 'docked'
  if (f.transfer) return 'transit'
  if (f.auto || f.thrust || f.throttle || f.guidance) return 'suspended'
  const m = measure(f)
  // Leave room for a manual braking burn on a descending impact trajectory.
  if (f.achieved && m.pe < 0 && m.vr < 0 && m.alt <= f.b.H + Math.max(1000, -120 * m.vr)) return 'impact'
  const encounter = f.b.children.some(
    (child) => m.ap + f.b.R >= child.D - child.soi && m.pe + f.b.R <= child.D + child.soi,
  )
  if (!encounter && stableOrbit(f.b, m)) return 'coast'
  // Integrate free flight when its conic can enter or leave a sphere of influence.
  if (m.alt > f.b.H + 1000 && (encounter || f.achieved)) return 'ballistic'
  return 'suspended'
}

function propagate(f: Flight, mode: VesselMode, elapsed: number) {
  if (!elapsed) return f
  if (mode === 'docked') dockedTick(f, elapsed)
  else {
    if (mode === 'coast') {
      coastPumps(f.stages, elapsed)
      const lap = period(f)
      Object.assign(f, coast(f, elapsed % lap))
      if (f.node && f.node.at <= f.t + elapsed) {
        const laps = 1 + Math.floor((f.t + elapsed - f.node.at) / lap)
        f.node = { ...f.node, at: f.node.at + laps * lap }
      }
    }
    if (mode === 'surface') rotateLanded(f, elapsed)
    f.t += elapsed
  }
  return f
}

// A parked low approach or a replay joins a different epoch. Carry both
// position and velocity with the ground so the same ridge stays underneath.
function moveWithGround(f: Pick<Flight, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>, b: Body, elapsed: number) {
  if (!elapsed || Math.hypot(f.x, f.y, f.z) - b.R > 5500) return
  const v = rotate(b, { x: f.vx, y: f.vy, z: f.vz }, elapsed)
  Object.assign(f, rotate(b, f, elapsed), { vx: v.x, vy: v.y, vz: v.z })
}

// Coast from the saved state on demand. Transfers have already been integrated
// to world time. Suspended controls retain mission time but adopt today's sky.
export function vesselSnapshot(entry: Vessel, now: number) {
  const session = createSession({ checkpoint: entry.checkpoint })
  const { state } = session
  const flight = required(state.f)
  if (moving.has(entry.mode)) propagate(flight, entry.mode, Math.max(0, now - entry.savedAt))
  else if (entry.mode === 'suspended' || entry.mode === 'impact')
    moveWithGround(flight, flight.b, now - entry.savedAt)
  state.steer = state.trim = state.yaw = state.bank = 0
  state.slide = state.heave = state.surge = state.lift = 0
  delete flight.jets
  if (flight.node?.armed) {
    delete flight.node
    state.warp = 1
  }
  if (entry.mode === 'impact') state.warp = 1
  state.pause = true
  const snapshot = flightSnapshot(session)
  snapshot.epoch = now - flight.t
  return snapshot
}
// A replay joins today's world. Rotate an in-progress transfer about its
// primary by the angle the destination swept since the checkpoint.
export function replaySnapshot(checkpoint: Checkpoint, clock: number) {
  const snapshot = structuredClone(checkpoint)
  const f = required(snapshot.flight, 'No flight to replay')
  const epoch = clock - f.t
  const bodies = createSession({ checkpoint }).state.bodies
  if (!f.orbit && !f.transfer) moveWithGround(f, bodies[f.body], epoch - snapshot.epoch)
  if (f.transfer && ['Cruise', 'Solar'].includes(f.transfer.leg)) {
    const target = bodies[f.transfer.target]
    const angle = target.rate * (epoch - (snapshot.epoch ?? 0))
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const rotate = (x: number, y: number) => [x * c + y * s, y * c - x * s]
    ;[f.x, f.y] = rotate(f.x, f.y)
    ;[f.vx, f.vy] = rotate(f.vx, f.vy)
  }
  snapshot.epoch = epoch
  return snapshot
}
export function vesselObject(entry: Vessel, bodies: Body[], worldStart: number): OwnedTraffic | undefined {
  if (isArchived(entry.mode)) return
  let { flight } = entry.checkpoint
  const b = bodies[flight.body]
  // Propagate a fresh position for each sample. Keep the tank references so
  // that fuel exchange updates the map immediately, even while paused.
  let seed = restoreFlight(flight, bodies)
  const curve = ['surface', 'impact', 'suspended'].includes(entry.mode) ? null : orbitGeometry(seed)
  return {
    id: entry.id,
    name: entry.name,
    number: entry.number,
    kind: 'ship',
    owned: true,
    mode: entry.mode,
    b,
    vertices: curve ? Array.from({ length: 193 }, (_, i) => curve.point((tau * i) / 192)) : [],
    at(time: number) {
      if (flight !== entry.checkpoint.flight) {
        flight = entry.checkpoint.flight
        seed = restoreFlight(flight, bodies)
      }
      const elapsed = Math.max(0, worldStart + time - entry.savedAt)
      const f = { ...seed }
      if (!moving.has(entry.mode)) {
        if (entry.mode === 'suspended' || entry.mode === 'impact') moveWithGround(f, b, elapsed)
        return f
      }
      // Map samples share a seed and can be requested out of time order.
      if (entry.mode === 'coast' && plumbed(seed.stages)) f.stages = cloneSupply(seed.stages)
      if (entry.mode === 'docked' || entry.mode === 'surface') {
        // Both station and surface samples use the observing flight's clock.
        f.t = time - elapsed
      }
      return propagate(f, entry.mode, elapsed)
    },
  }
}

function eventText(e: LogEvent, flight: Flight) {
  switch (e.type) {
    case 'launch':
      return 'Liftoff'
    case 'staged':
      return e.message || 'Stage separation'
    case 'encounter':
      return 'Entered ' + flight.b.name + ' sphere of influence'
    case 'orbit':
      return 'Orbit achieved'
    case 'docked':
      return 'Docked at Meridian'
    case 'undock':
      return 'Released from Meridian'
    case 'landed':
      return 'Touchdown at ' + required(e.speed).toFixed(1) + ' m/s'
    case 'liftoff':
      return 'Surface departure'
    case 'transfer':
      return e.leg === 'Window' || e.leg === 'Wait'
        ? 'Transfer to ' + flight.bodies[required(e.target)].name
        : null
    case 'sample':
    case 'refueled':
    case 'burn':
      return e.message
    case 'ended':
      return e.result
  }
}

export function registry(
  storage: Store | undefined,
  onFailure = () => {},
  system?: { id: string; systemTime: number },
) {
  const prefix = localKey('apogee-vessel-v1-', system)
  const entries = new Map<string, Vessel>()
  let active: ActiveVessel | null = null,
    clock = system?.systemTime ?? 0,
    base = 0,
    serial = 0
  function read() {
    if (!storage) return onFailure()
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (!key?.startsWith(prefix)) continue
        const json = storage.getItem(key)
        const e = json ? parseVessel(json) : undefined
        if (e && e.id === key.slice(prefix.length)) {
          entries.set(e.id, e)
          serial = Math.max(serial, e.number)
          if (!system) clock = Math.max(clock, e.savedAt)
        }
      }
    } catch {
      onFailure()
    }
  }
  read()
  function begin(name: string, session?: Session) {
    const source = session?.state.f
    if (active) throw Error('Park the current flight before launching another')
    const number = ++serial
    const id = 'v' + crypto.getRandomValues(new Uint32Array(2)).join('')
    base = clock - (source?.t ?? 0)
    active = { id, number, name, history: [] }
    if (source && session)
      active.history.push({
        t: source.t,
        body: source.b.id,
        text: source.fieldTrip ? 'Field survey started' : 'Flight resumed',
        checkpoint: flightSnapshot(session),
      })
  }
  function record(event: LogEvent, session: Session, entry: ActiveVessel | null = active) {
    const f = session.state.f
    if (!entry || !f) return
    const text = eventText(event, f)
    if (!text) return
    const mark: LogEntry = {
      t: f.t,
      body: f.b.id,
      text,
    }
    if (
      ['launch', 'encounter', 'orbit', 'docked', 'landed', 'sample', 'burn'].includes(event.type) &&
      !f.end
    ) {
      mark.checkpoint = flightSnapshot(session)
      // Limit storage per flight while retaining the original launch.
      const points = entry.history.filter((item) => item.checkpoint)
      if (points.length >= 10) delete points[1].checkpoint
    }
    entry.history.push(mark)
  }

  // A committed transfer keeps its flight director. Run the same integrator
  // through each encounter and burn, then hand the ship back to Kepler coast.
  const pilots = new Map<Vessel, Session>()
  const dirty = new Set<Vessel>()
  function advance(now: number, announce: (message: string) => void = () => {}) {
    let changed = false
    for (const entry of entries.values()) {
      if (entry === active || !integrated.has(entry.mode) || entry.savedAt >= now) continue
      let pilot = pilots.get(entry)
      if (!pilot) {
        pilot = createSession({ checkpoint: entry.checkpoint })
        pilot.state.pause = false
        const session = pilot
        session.subscribe((e) => {
          record(e, session, entry)
          if (e.type === 'notice' && e.message) {
            announce(entry.name + ' · ' + e.message)
            if (entry.history.at(-1)?.t !== session.state.f?.t || e.message.includes('burn'))
              record({ type: 'burn', message: e.message }, session, entry)
          }
        })
        pilots.set(entry, pilot)
      }
      const f = required(pilot.state.f)
      const end = f.t + (now - entry.savedAt)
      const body = f.b,
        leg = f.transfer?.leg
      while (f.transfer && !f.end && end - f.t > 1e-7) pilot.tick(end - f.t)
      const previous = entry.mode
      entry.mode = vesselMode(f)
      while (entry.mode === 'ballistic' && end - f.t > 1e-7) {
        const from = f.b
        const dt = Math.min(end - f.t, from.id === 0 ? 120 : 0.5)
        step(f, dt)
        if (f.b !== from) {
          delete f.node
          delete f.manualBurn
          delete f.dock
          record({ type: 'encounter' }, pilot, entry)
          announce(entry.name + ' · Entered ' + f.b.name + ' space')
        }
        f.event = ''
        entry.mode = vesselMode(f)
      }
      if (entry.mode === 'impact') {
        const text = 'Impact course · Flight paused above ' + f.b.name
        entry.history.push({ body: f.b.id, t: f.t, text })
        announce(entry.name + ' · ' + text)
      }
      if (!integrated.has(entry.mode)) {
        pilots.delete(entry)
        if (moving.has(entry.mode)) propagate(f, entry.mode, Math.max(0, end - f.t))
      }
      changed ||= previous !== entry.mode || body !== f.b || leg !== f.transfer?.leg
      entry.savedAt = now - Math.max(0, end - f.t)
      entry.checkpoint = flightSnapshot(pilot)
      dirty.add(entry)
    }
    return changed
  }
  advance(clock)
  function store(session: Session, terminal?: ArchiveMode) {
    if (!active || !session.state.f) return true
    const f = session.state.f
    clock = base + f.t
    const saved: Vessel = Object.assign(active, {
      mode: terminal || vesselMode(f),
      savedAt: clock,
      updated: Date.now(),
      checkpoint: flightSnapshot(session),
    })
    entries.set(saved.id, saved)
    try {
      if (!storage) throw Error('Fleet storage unavailable')
      for (const entry of dirty) storage.setItem(prefix + entry.id, JSON.stringify(entry))
      dirty.clear()
      storage.setItem(prefix + active.id, JSON.stringify(active))
      return true
    } catch {
      onFailure()
      return false
    }
  }
  function transfer(session: Session, id: string, send: boolean, amount: number) {
    const other = entries.get(id)
    const f = session.state.f
    if (!active || !f || !other || active === other || !(amount > 0)) return 0
    const target = vesselObject(other, f.bodies, base)
    if (!target || !canExchange(f, target)) return 0
    // Exchange against today's balances. Replaying the coast after filling
    // a parked vessel would put fuel into the wrong tank.
    const now = base + f.t
    const stack = other.checkpoint.flight.stages
    const advanced =
      other.mode === 'coast' && now > other.savedAt && stack.some((s) => s.tanks)
        ? vesselSnapshot(other, now)
        : undefined
    const parked = advanced?.flight ?? other.checkpoint.flight
    const kg = send ? pump(f, parked, amount) : pump(parked, f, amount)
    if (!kg) return 0
    if (advanced) {
      other.checkpoint = advanced
      other.savedAt = now
    }
    const label = Math.round(kg) + ' kg fuel'
    active.history.push({ body: f.b.id, t: f.t, text: label + (send ? ' to ' : ' from ') + other.name })
    other.history.push({
      body: f.b.id,
      t: target.at(f.t).t,
      text: label + (send ? ' from ' : ' to ') + active.name,
    })
    try {
      required(storage).setItem(prefix + other.id, JSON.stringify(other))
    } catch {
      onFailure()
    }
    store(session)
    return kg
  }
  function park(session: Session, terminal?: ArchiveMode) {
    if (!active) return true
    const f = session.state.f
    if (!f) return false
    if (!terminal && f.node?.armed) {
      delete f.node
      session.state.warp = 1
      active.history.push({ body: f.b.id, t: f.t, text: 'Maneuver cancelled on switching · Coasting' })
    }
    advance(base + f.t)
    store(session, terminal)
    active = null
    base = clock
    return true
  }
  function take(id: string) {
    const entry = entries.get(id)
    if (!entry || active || isArchived(entry.mode)) return
    pilots.delete(entry)
    const checkpoint = vesselSnapshot(entry, clock)
    active = entry
    base = clock - checkpoint.flight.t
    return checkpoint
  }
  return {
    begin,
    park,
    take,
    record,
    store,
    transfer,
    tick(f: Flight, announce?: (message: string) => void) {
      return advance(base + f.t, announce)
    },
    get active() {
      return active
    },
    syncClock(now: number) {
      if (active || now <= clock) return false
      clock = now
      advance(clock)
      return true
    },
    get clock() {
      return clock
    },
    get fleet() {
      return this.entries.filter((e) => !isArchived(e.mode))
    },
    get entries() {
      return [...entries.values()].sort((a, b) => b.updated - a.updated || b.number - a.number)
    },
    find: (id: string) => entries.get(id),
    objects(bodies: Body[]) {
      return [...entries.values()]
        .filter((e) => e !== active)
        .map((e) => vesselObject(e, bodies, active ? base : clock))
        .filter((o) => o !== undefined)
    },
  }
}
