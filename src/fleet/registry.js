import { canExchange, pump } from './rendezvous.js'
import { coast, orbitGeometry, period } from '../flight/maneuvers.js'
import { measure, stableOrbit, step, tau } from '../flight/sim.js'
import { rotateLanded } from '../flight/rotation.js'
import { dockedTick } from '../flight/docking.js'
import { createSession } from '../flight/session.js'

const prefix = 'apogee-vessel-v1-'
const integrated = new Set(['transit', 'ballistic'])
const moving = new Set(['surface', 'coast', 'docked'])
const archived = new Set(['lost', 'recovered', 'retired'])
export function vesselMode(f) {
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

function propagate(f, mode, elapsed) {
  if (!elapsed) return f
  if (mode === 'docked') dockedTick(f, elapsed)
  else {
    if (mode === 'coast') {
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

// Coast from the saved state on demand. Transfers have already been integrated
// to world time. Suspended controls retain mission time but adopt today's sky.
export function vesselSnapshot(entry, now) {
  const session = createSession({ checkpoint: entry.checkpoint })
  const { state } = session
  if (moving.has(entry.mode)) propagate(state.f, entry.mode, Math.max(0, now - entry.savedAt))
  state.steer = state.trim = state.yaw = state.bank = 0
  state.slide = state.heave = state.surge = state.lift = 0
  delete state.f.jets
  if (state.f.node?.armed) {
    delete state.f.node
    state.warp = 1
  }
  if (entry.mode === 'impact') state.warp = 1
  state.pause = true
  const snapshot = session.snapshot()
  snapshot.epoch = now - state.f.t
  return snapshot
}
// A replay joins today's world. Rotate an in-progress transfer about its
// primary by the angle the destination swept since the checkpoint.
export function replaySnapshot(checkpoint, clock) {
  const snapshot = structuredClone(checkpoint)
  const f = snapshot.flight
  const epoch = clock - f.t
  if (['Cruise', 'Solar'].includes(f.transfer?.leg)) {
    const target = createSession({ checkpoint }).state.f.transfer.target
    const angle = target.rate * (epoch - (snapshot.epoch ?? 0))
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const rotate = (x, y) => [x * c + y * s, y * c - x * s]
    ;[f.x, f.y] = rotate(f.x, f.y)
    ;[f.vx, f.vy] = rotate(f.vx, f.vy)
  }
  snapshot.epoch = epoch
  return snapshot
}
export function vesselObject(entry, bodies, worldStart) {
  if (archived.has(entry.mode)) return
  const { flight } = entry.checkpoint
  const b = bodies[flight.body]
  const seed = { ...flight, b }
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
    at(time) {
      if (!moving.has(entry.mode)) return { ...entry.checkpoint.flight, b }
      const elapsed = Math.max(0, worldStart + time - entry.savedAt)
      const f = { ...seed }
      if (entry.mode === 'docked') {
        // Meridian uses the current flight's epoch on the map.
        f.t = time - elapsed
      }
      return propagate(f, entry.mode, elapsed)
    },
  }
}

function eventText(e, flight) {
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
      return 'Touchdown at ' + e.speed.toFixed(1) + ' m/s'
    case 'liftoff':
      return 'Surface departure'
    case 'transfer':
      return e.leg === 'Window' || e.leg === 'Wait' ? 'Transfer to ' + flight.bodies[e.target].name : null
    case 'sample':
    case 'refueled':
    case 'burn':
      return e.message
    case 'ended':
      return e.result
  }
}

export function registry(storage, onFailure = () => {}) {
  const entries = new Map()
  let active = null,
    clock = 0,
    base = 0,
    serial = 0
  function read() {
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (!key?.startsWith(prefix)) continue
        let e
        try {
          e = JSON.parse(storage.getItem(key))
        } catch {
          continue
        }
        if (
          e?.id === key.slice(prefix.length) &&
          e.checkpoint?.version === 1 &&
          Number.isFinite(e.number) &&
          Number.isFinite(e.savedAt) &&
          Array.isArray(e.checkpoint.flight?.stages) &&
          Array.isArray(e.history)
        ) {
          entries.set(e.id, e)
          serial = Math.max(serial, e.number)
          clock = Math.max(clock, e.savedAt)
        }
      }
    } catch {
      onFailure()
    }
  }
  read()
  function begin(name, session) {
    const source = session?.state.f
    if (active) throw Error('Park the current flight before launching another')
    const number = ++serial
    const id = 'v' + crypto.getRandomValues(new Uint32Array(2)).join('')
    base = clock - (source?.t ?? 0)
    active = { id, number, name, history: [] }
    if (source)
      active.history.push({
        t: source.t,
        body: source.b.id,
        text: source.fieldTrip ? 'Field survey started' : 'Flight resumed',
        checkpoint: session.snapshot(),
      })
    entries.set(id, active)
  }
  function record(event, session, entry = active) {
    const f = session.state.f
    if (!entry || !f) return
    const text = eventText(event, f)
    if (!text) return
    const mark = { t: f.t, body: f.b.id, text }
    if (
      ['launch', 'encounter', 'orbit', 'docked', 'landed', 'sample', 'burn'].includes(event.type) &&
      !f.end
    ) {
      mark.checkpoint = session.snapshot()
      // Limit storage per flight while retaining the original launch.
      const points = entry.history.filter((item) => item.checkpoint)
      if (points.length >= 10) delete points[1].checkpoint
    }
    entry.history.push(mark)
  }

  // A committed transfer keeps its flight director. Run the same integrator
  // through each encounter and burn, then hand the ship back to Kepler coast.
  const pilots = new Map()
  const dirty = new Set()
  function advance(now, announce = () => {}) {
    let changed = false
    for (const entry of entries.values()) {
      if (entry === active || !integrated.has(entry.mode) || entry.savedAt >= now) continue
      let pilot = pilots.get(entry)
      if (!pilot) {
        pilot = createSession({ checkpoint: entry.checkpoint })
        pilot.state.pause = false
        pilot.subscribe((e) => {
          record(e, pilot, entry)
          if (e.type === 'notice') {
            announce(entry.name + ' · ' + e.message)
            if (entry.history.at(-1)?.t !== pilot.state.f.t || e.message.includes('burn'))
              record({ type: 'burn', message: e.message }, pilot, entry)
          }
        })
        pilots.set(entry, pilot)
      }
      const f = pilot.state.f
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
      entry.checkpoint = pilot.snapshot()
      dirty.add(entry)
    }
    return changed
  }
  advance(clock)
  function store(session, terminal) {
    if (!active || !session.state.f) return true
    const f = session.state.f
    clock = base + f.t
    Object.assign(active, {
      mode: terminal || vesselMode(f),
      savedAt: clock,
      updated: Date.now(),
      checkpoint: session.snapshot(),
    })
    try {
      for (const entry of dirty) storage.setItem(prefix + entry.id, JSON.stringify(entry))
      dirty.clear()
      storage.setItem(prefix + active.id, JSON.stringify(active))
      return true
    } catch {
      onFailure()
      return false
    }
  }
  function transfer(session, id, send, amount) {
    const other = entries.get(id)
    const f = session.state.f
    if (
      !active ||
      !other ||
      active === other ||
      other.checkpoint.scale !== session.state.scale ||
      !(amount > 0)
    )
      return 0
    const target = vesselObject(other, f.bodies, base)
    if (!canExchange(f, target)) return 0
    const parked = other.checkpoint.flight
    const kg = send ? pump(f, parked, amount) : pump(parked, f, amount)
    if (!kg) return 0
    const label = Math.round(kg) + ' kg fuel'
    active.history.push({ body: f.b.id, t: f.t, text: label + (send ? ' to ' : ' from ') + other.name })
    other.history.push({
      body: f.b.id,
      t: target.at(f.t).t,
      text: label + (send ? ' from ' : ' to ') + active.name,
    })
    try {
      storage.setItem(prefix + other.id, JSON.stringify(other))
    } catch {
      onFailure()
    }
    store(session)
    return kg
  }
  function park(session, terminal) {
    if (!active) return true
    const f = session.state.f
    if (!terminal && f.node?.armed) {
      delete f.node
      session.state.warp = 1
      active.history.push({ body: f.b.id, t: f.t, text: 'Maneuver cancelled on switching · Coasting' })
    }
    advance(base + session.state.f.t)
    store(session, terminal)
    active = null
    base = clock
    return true
  }
  function take(id) {
    const entry = entries.get(id)
    if (!entry || active || archived.has(entry.mode)) return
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
    tick(f, announce) {
      return advance(base + f.t, announce)
    },
    get active() {
      return active
    },
    get clock() {
      return clock
    },
    get fleet() {
      return this.entries.filter((e) => !archived.has(e.mode))
    },
    get entries() {
      return [...entries.values()].sort((a, b) => b.updated - a.updated || b.number - a.number)
    },
    find: (id) => entries.get(id),
    objects(bodies, scale) {
      return [...entries.values()]
        .filter((e) => e !== active && e.checkpoint.scale === scale)
        .map((e) => vesselObject(e, bodies, active ? base : clock))
        .filter(Boolean)
    },
  }
}
