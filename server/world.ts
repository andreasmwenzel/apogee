import { randomBytes, randomUUID } from 'node:crypto'
import { canPlan } from '../src/flight/maneuvers.ts'
import { pump, rendezvousPlans, separation, tankLevels } from '../src/fleet/rendezvous.ts'
import { crewMember } from '../src/crew.ts'
import { createSession, type Session } from '../src/flight/session.ts'
import { trackAscent } from '../src/flight/coach.ts'
import { required } from '../src/required.ts'
import { finite } from '../src/validation.ts'
import {
  speeds,
  type Room,
  type Sample,
  type Ship,
  type StoredShip,
  type World,
  type Packet,
} from '../src/worlds/types.ts'
import type { Archive } from './archive.ts'
import { advance } from './timeline.ts'

export function label(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 32) : fallback
}
export interface Client {
  id: string
  send: (data: Packet) => void
}
interface Vessel {
  record: StoredShip
  session: Session
}

function release(session: Session) {
  const s = session.state
  s.steer = s.trim = s.yaw = s.bank = s.heave = s.surge = s.slide = s.lift = 0
  if (s.f) delete s.f.jets
}
function live(ship: Vessel) {
  return ship.record.status !== 'retired' && !ship.session.state.f?.end
}
// Preserve ignition, a detailed ascent, changes of primary, the branch point and
// the last minute of flight. Prefer dropping closely spaced samples from long coasts.
function compress(points: Sample[], fork: number) {
  const costs = []
  for (let i = 1; i < points.length - 1; i++) {
    const [time, body] = points[i]
    const previous = points[i - 1],
      next = points[i + 1]
    if (
      time < 300 ||
      previous[1] !== body ||
      next[1] !== body ||
      Math.abs(time - fork) < 1e-6 ||
      i > points.length - 65
    )
      continue
    costs.push({ i, gap: next[0] - previous[0] })
  }
  const drop = new Set<number>()
  for (const { i } of costs.sort((a, b) => a.gap - b.gap)) {
    if (!drop.has(i - 1) && !drop.has(i + 1)) drop.add(i)
    if (drop.size === 256) break
  }
  // Bursts of input or repeated body changes must still have a bounded footprint.
  if (drop.size < 64)
    for (let i = 1; i < points.length - 65; i += 2) {
      if (Math.abs(points[i][0] - fork) > 1e-6) drop.add(i)
      if (drop.size === 128) break
    }
  return points.filter((_, i) => !drop.has(i))
}
function sample({ session, record }: Vessel, force = false) {
  const f = required(session.state.f)
  const status = f.end ? 'lost' : f.landed ? 'landed' : f.docked ? 'docked' : f.orbit ? 'orbit' : 'flying'
  const changed = status !== record.status
  record.status = status
  if (f.transfer) record.target = f.transfer.target.id
  else if (f.b.id !== f.origin && f.b.id !== 0 && !record.target) record.target = f.b.id
  const points = record.samples
  const last = points.at(-1)
  if (last && last[0] === f.t) return
  // Preserve more detail during ascent and encounters than during multi-day coasts.
  const interval =
    status === 'flying' && f.b.id !== 0 && !f.transfer
      ? 1
      : Math.max(0.5, Math.hypot(f.x, f.y, f.z) / Math.max(1, Math.hypot(f.vx, f.vy, f.vz)) / 48)
  if (last && !force && !changed && last[1] === f.b.id && f.t - last[0] < interval) return
  points.push([f.t, f.b.id, f.x, f.y, f.z])
  if (points.length > 1024) {
    record.samples = compress(points, (record.fork ?? -1) - session.state.epoch)
  }
}
function summary({ record, session }: Vessel): Ship {
  const { id, name, crew, pilot, status } = record
  const f = required(session.state.f)
  const { b, x, y, z, vx, vy, vz } = f
  const { fuel, full } = tankLevels(f)
  return {
    id,
    name,
    crew,
    pilot,
    status,
    coasting: status === 'orbit' && canPlan(f) && !f.node,
    fuel,
    capacity: full,
    body: b.id,
    vector: [x, y, z, vx, vy, vz],
  }
}

export function openWorld(db: Archive, info: World, capacity: number, evict: (c: Client) => void) {
  const pilots = db.members(info.id)
  const clients = new Set<Client>()
  let saves = db.saves(info.id)
  let paused = true,
    invite: string | undefined,
    request: string | undefined
  const clock = { time: info.time, rate: 1 }
  let autoSave = Date.now()
  let changed = true,
    effective = 1
  const unsaved = new Set<Vessel>()
  const ships: Vessel[] = db.load(info.id).map((record) => {
    const session = createSession({ checkpoint: record.checkpoint })
    release(session)
    return { record, session }
  })
  const member = (id: unknown) => pilots.find((p) => p.id === id)
  const assigned = (id: string) => ships.find((s) => s.record.pilot === id)
  function persist() {
    info.time = clock.time
    db.persist(
      info,
      [...unsaved].map((ship) => {
        ship.record.checkpoint = ship.session.snapshot()
        return ship.record
      }),
    )
    unsaved.clear()
  }
  function save(name: string, kind: 'manual' | 'periodic' | 'hosting') {
    for (const ship of ships)
      if (live(ship)) {
        sample(ship, true)
        unsaved.add(ship)
      }
    persist()
    db.save(info, name, kind)
    saves = db.saves(info.id)
    autoSave = Date.now()
  }
  function publish() {
    changed = false
    const list = ships.map(summary)
    for (const c of clients) {
      const host = c.id === info.owner
      const checkpoint = assigned(c.id)?.session.snapshot()
      if (checkpoint) Object.assign(checkpoint, { pause: paused, warp: clock.rate })
      const room: Room = {
        ...info,
        ...clock,
        paused,
        effective: paused ? 0 : effective,
        hosting: !!invite,
        capacity,
        pilots,
        ships: list,
        ...(host && { invite, request }),
        saves: host ? saves : [],
        checkpoint,
      }
      c.send({ type: 'room', room })
    }
  }
  function unassign(ship: Vessel) {
    release(ship.session)
    ship.record.pilot = null
    unsaved.add(ship)
  }
  function assign(ship: Vessel, id: string | null) {
    if (id) {
      const previous = assigned(id)
      if (previous) unassign(previous)
    }
    unassign(ship)
    ship.record.pilot = id
  }
  function leave(c: Client) {
    if (!clients.delete(c)) return
    const p = member(c.id)
    if (p) p.online = false
    const ship = assigned(c.id)
    if (ship) {
      release(ship.session)
      unsaved.add(ship)
    }
    if (c.id === info.owner) {
      paused = true
      invite = undefined
      for (const guest of clients) evict(guest)
    }
    persist()
    publish()
  }
  function enter(c: Client, code?: unknown) {
    if (member(c.id)?.online) return 'You already have this world open.'
    if (c.id !== info.owner && (!invite || (!member(c.id) && code !== invite)))
      return 'Ask the host to open the session and send an invite.'
    if (clients.size >= capacity) return 'This session is full.'
    if (!member(c.id)) {
      if (pilots.length >= 64) return 'The host needs to remove an inactive member first.'
      db.grant(info.id, c.id, false)
      pilots.push({ id: c.id, name: db.identify(c.id), launch: false, online: false })
    }
    const p = required(member(c.id))
    p.name = db.identify(c.id)
    p.online = true
    clients.add(c)
    publish()
  }
  function tick() {
    if (paused) return
    changed = true
    if (clock.time >= Date.UTC(9999, 0, 1) / 1000) {
      paused = true
      return
    }
    const active = ships.filter(live)
    const before = clock.time
    advance(
      clock,
      active.map((s) => s.session),
    )
    effective = Math.round((clock.time - before) * 60)
    for (const ship of active) {
      unsaved.add(ship)
      trackAscent(required(ship.session.state.f))
      sample(ship)
    }
    if (Date.now() - autoSave > 300000) save('Automatic checkpoint', 'periodic')
  }
  function command(c: Client, m: Record<string, unknown>) {
    const host = c.id === info.owner
    const current = assigned(c.id)
    const ship = ships.find((s) => s.record.id === m.ship)
    const pilot = member(m.pilot)
    if (m.type === 'approach' || m.type === 'donate') {
      if (
        !current ||
        m.from !== current.record.id ||
        !ship ||
        current === ship ||
        !live(current) ||
        !live(ship)
      )
        return 'Choose another live ship.'
      const own = required(current.session.state.f),
        other = required(ship.session.state.f)
      if (own.b.id !== other.b.id || !canPlan(own) || !canPlan(other) || own.node || other.node)
        return 'Both pilots must coast around the same body.'
      if (m.type === 'donate') {
        const { range, speed } = separation(own, other)
        if (range > 100 || speed >= 1) return 'Move within 100 m and below 1 m/s relative speed.'
        if (!finite(m.kg) || m.kg <= 0 || !pump(own, other, m.kg))
          return 'Check tank space and available propellant.'
        unsaved.add(ship)
      } else {
        // Each session has its own bodies, phased to its launch. Coordinates are
        // already simultaneous and body-relative, so use the donor's frame.
        const plan = rendezvousPlans(own, { ...other, b: own.b })[0]
        if (!plan) return 'No safe approach from these orbits.'
        own.node = plan.node
        if (!current.session.dispatch({ type: 'execute' })) {
          delete own.node
          return 'Cannot execute this approach. Check the available fuel.'
        }
        current.session.state.warp = clock.rate
      }
      unsaved.add(current)
      persist()
      publish()
      return
    }
    if (m.type === 'control') {
      if (!current || ship !== current || !live(current) || typeof m.command !== 'string')
        return 'Select a ship assigned to you.'
      if (['launch', 'fieldTrip', 'warp', 'pause', 'cancel'].includes(m.command))
        return 'Use the world controls.'
      changed = true
      unsaved.add(current)
      const s = current.session.state
      if (m.command === 'bearing' && s.f?.eva && s.f.walk && finite(m.value)) {
        s.f.walk.bearing = m.value
        return
      }
      if (!current.session.dispatch({ type: m.command, value: m.value }))
        return 'Command unavailable in this flight phase.'
      s.warp = clock.rate
      s.pause = false
      sample(
        current,
        ['stage', 'execute', 'route', 'transfer', 'relaunch', 'land', 'return'].includes(m.command),
      )
      return
    }
    if (m.type === 'export' && ship) {
      c.send({ type: 'blueprint', name: ship.record.name, config: required(ship.session.state.f).config })
      return
    }
    if (m.type === 'launch') {
      if (!member(c.id)?.launch) return 'The host must grant launch permission.'
      if (ships.filter(live).length >= 20) return 'Retire an active ship first.'
      const session = createSession({ epoch: clock.time, rotation: true })
      if (
        !session.dispatch({
          type: 'launch',
          value: { site: m.site, config: m.config, auto: m.auto === true },
        })
      )
        return 'Check the assembly, thrust and launch site.'
      while (session.state.count) session.tick()
      const vessel: Vessel = {
        session,
        record: {
          id: randomUUID(),
          name: label(m.name, 'Untitled'),
          pilot: null,
          crew: crewMember(m.crew).id,
          real: Date.now() / 1000,
          checkpoint: session.snapshot(),
          samples: [],
          status: 'flying',
          target: null,
        },
      }
      sample(vessel)
      ships.push(vessel)
      assign(vessel, c.id)
    } else if (m.type === 'release' && current) {
      unassign(current)
    } else if (m.type === 'request' && !host && finite(m.rate) && [0, ...speeds].includes(m.rate)) {
      request =
        required(member(c.id)).name + ' requests ' + (m.rate ? m.rate.toLocaleString('en-US') + '×' : 'pause')
    } else if (!host) return 'Only the host can change this.'
    else if (m.type === 'clock' && finite(m.rate) && [0, ...speeds].includes(m.rate)) {
      paused = !m.rate
      if (m.rate) effective = clock.rate = m.rate
      else
        for (const s of ships) {
          release(s.session)
          if (live(s)) unsaved.add(s)
        }
      request = undefined
    } else if (m.type === 'dismiss') request = undefined
    else if (m.type === 'host') {
      if (!invite) {
        save('Before hosting', 'hosting')
        invite = randomBytes(18).toString('hex')
      } else {
        invite = undefined
        for (const guest of clients) if (guest !== c) evict(guest)
      }
    } else if (m.type === 'share') info.shared = !info.shared
    else if (m.type === 'save') save(label(m.name, 'Manual checkpoint'), 'manual')
    else if (m.type === 'grant' && pilot && pilot.id !== c.id) {
      pilot.launch = !pilot.launch
      db.grant(info.id, pilot.id, pilot.launch)
    } else if (m.type === 'remove' && pilot && pilot.id !== c.id) {
      const previous = assigned(pilot.id)
      if (previous) unassign(previous)
      const connection = [...clients].find((client) => client.id === pilot.id)
      if (connection) evict(connection)
      db.remove(info.id, pilot.id)
      pilots.splice(pilots.indexOf(pilot), 1)
      if (invite) invite = randomBytes(18).toString('hex')
    } else if (m.type === 'assign' && ship && live(ship) && (pilot || m.pilot === null)) {
      assign(ship, pilot?.id ?? null)
    } else if (m.type === 'crew' && ship) {
      unsaved.add(ship)
      ship.record.crew = crewMember(m.crew).id
    } else if (m.type === 'retire' && ship && live(ship)) {
      sample(ship, true)
      unassign(ship)
      ship.record.status = 'retired'
    } else return 'That action is no longer available.'
    persist()
    publish()
  }
  return {
    info,
    clients,
    enter,
    reconnect(c: Client) {
      clients.add(c)
      const ship = assigned(c.id)
      if (ship) {
        release(ship.session)
        unsaved.add(ship)
      }
      if (c.id === info.owner) paused = true
      publish()
    },
    leave,
    command,
    tick,
    publish: () => {
      if (changed) publish()
    },
    flush: () => {
      if (info.time !== clock.time || unsaved.size) persist()
    },
    persist,
    suspend: () => {
      paused = true
      changed = false
      for (const c of clients)
        c.send({
          type: 'error',
          message: 'Simulation stopped. The server could not update this world. Check the server log.',
        })
    },
    accepts: (code: string) => !!invite && invite === code,
    branch: (id: string, name: string) => db.branch(info, id, name),
  }
}
export type ActiveWorld = ReturnType<typeof openWorld>
