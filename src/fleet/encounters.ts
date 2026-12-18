import type { Released } from '../flight/separation.ts'
import type { FleetDebris } from './debris.ts'
import { freeFlight, resolveContacts, touching, type Sweep } from '../flight/contact.ts'
import { railTarget, reachOf } from '../flight/debris-rails.ts'
import {
  pieceReach,
  encounter,
  approach,
  collisionCourse,
  lookAhead,
  sweptReach,
} from '../flight/encounter.ts'
import { rotateBody } from '../flight/rcs.ts'
import { coast, period } from '../flight/maneuvers.ts'
import { createSession, type Session } from '../flight/session.ts'
import type { Traffic } from '../flight/session-state.ts'
import type { Flight } from '../flight/sim.ts'
import { required } from '../required.ts'
import type { Vessel } from './registry.ts'

// Sample from the saved attitude every time. Map and collision queries
// can arrive out of order. Only translation repeats each orbital period.
export function coastPose(seed: Flight, elapsed: number, lap: number) {
  const { pitch, yaw, bank, rate, yawRate, rollRate } = seed
  const attitude = { pitch, yaw, bank, rate, yawRate, rollRate }
  if (rate || yawRate || rollRate) rotateBody(attitude, elapsed)
  return { ...coast(seed, elapsed % lap), pitch: attitude.pitch, yaw: attitude.yaw, bank: attitude.bank }
}

function orbit(entry: Vessel) {
  const seed = required(createSession({ checkpoint: entry.checkpoint }).state.f)
  const lap = period(seed)
  const reach = reachOf(seed)
  const pose = { ...seed }
  let sample = seed,
    sampledAt = entry.savedAt
  return {
    reach,
    // Tangent extrapolation is only a rejection test. Surface gravity
    // bounds the parked orbit's acceleration over the whole interval.
    distant(f: Pick<Flight, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>, now: number, dt: number, range: number) {
      const t = now - sampledAt
      const { x, y, z, vx, vy, vz, b } = sample
      const margin = range + 1 + (b.gravity * ((Math.abs(t) + dt) ** 2 + dt ** 2)) / 2
      return (
        Math.abs(x + t * vx - f.x) > margin + dt * Math.abs(vx - f.vx) ||
        Math.abs(y + t * vy - f.y) > margin + dt * Math.abs(vy - f.vy) ||
        Math.abs(z + t * vz - f.z) > margin + dt * Math.abs(vz - f.vz)
      )
    },
    at(now: number) {
      const elapsed = Math.max(0, now - entry.savedAt)
      sampledAt = now
      sample = elapsed ? Object.assign(pose, coastPose(seed, elapsed, lap)) : seed
      return sample
    },
  }
}

// Use the same saved conic as boarding and the map. Only materialize a
// mutable second vehicle when it can actually reach the active hull.
export function fleetTraffic(host: {
  debris: FleetDebris
  entries: () => Iterable<Vessel>
  active: () => Pick<Vessel, 'id' | 'number' | 'debris'> | null
  epoch: () => number
  restore: (entry: Vessel, now: number) => Session
  commit: (entry: Vessel, session: Session, now: number, speed: number) => void
}): Traffic {
  const cache = new WeakMap<Vessel['checkpoint'], ReturnType<typeof orbit>>()
  return (state, seconds) => {
    const f = state.f,
      pilot = host.active()
    if (!pilot || !f || !freeFlight(f)) return
    const now = host.epoch() + f.t
    const body = f.b
    const near: { entry: Vessel; start: Sweep['start']; rail: ReturnType<typeof orbit> }[] = []
    const released = f.released
    let stagesNear = false
    let warning = ''
    let reach: number | undefined
    for (const entry of host.entries()) {
      if (entry === pilot || entry.mode !== 'coast' || entry.checkpoint.flight.body !== body.id) continue
      let rail = cache.get(entry.checkpoint)
      if (!rail) {
        rail = orbit(entry)
        cache.set(entry.checkpoint, rail)
      }
      reach ??= reachOf(f)
      const range = reach + rail.reach
      const horizon = seconds > 1 / 60 ? lookAhead : seconds
      // The carrier may be well clear by the time a motor crosses a parked orbit.
      const stages = released?.some(
        (p) => p.hit == null && !rail.distant(p, now, horizon, rail.reach + pieceReach(p, horizon)),
      )
      if (!stages && rail.distant(f, now, horizon, range)) continue
      const other = rail.at(now)
      if (seconds > 1 / 60 && approach(f, other, range, lookAhead) && collisionCourse(f, other))
        warning = entry.name + ' · collision course'
      // Two gravitational accelerations bounded by surface gravity. Pad
      // short powered steps for acceleration and rounding at the boundary.
      if (
        stages &&
        released &&
        seconds > 1 / 60 &&
        encounter(
          [{ id: entry.number, f: other }],
          [{ id: pilot.number, body, pieces: released, station: false }],
        )
      )
        warning = entry.name + ' · debris on collision course'
      const threatened =
        stages &&
        released?.some(
          (p) =>
            p.hit == null &&
            approach(
              other,
              p,
              rail.reach + pieceReach(p, seconds) + body.gravity * seconds ** 2 + 1,
              seconds,
            ),
        )
      if (threatened) stagesNear = true
      if (threatened || sweptReach(f, other, range, seconds))
        near.push({ entry, rail, start: { x: other.x, y: other.y, z: other.z } })
    }
    const field = host.debris
    if (!near.length && !warning && !field.groups.length && !released) return
    const accelerated = seconds > 1 / 60
    if (accelerated && field.groups.length && encounter([{ id: pilot.number, f }], field.obstacles()))
      warning = 'Debris · collision course'
    const fieldLimit = accelerated ? field.physicalLimit(f, seconds) : undefined
    const physicalLimit = fieldLimit ?? (warning || near.length ? 50 : undefined)

    const start = { x: f.x, y: f.y, z: f.z }
    return {
      warning,
      physicalLimit,
      observers: stagesNear
        ? [railTarget(f), ...near.map(({ rail }) => railTarget(rail.at(now)))]
        : undefined,
      resolve(dt) {
        if (body !== f.b && released)
          field.retain(pilot, f, body.id, now + dt, released, state.mode === 'debug')
        field.advance(now + dt, f)
        if (body !== f.b || !freeFlight(f)) return
        const current = { id: pilot.number, f, start }
        // Probe the group once. A stage or hull impulse can turn an initial
        // miss into a second hit within the remaining fraction of this tick.
        const restoreNear =
          near.length > 0 &&
          (stagesNear ||
            field.hasLocal(body.id) ||
            near.some(({ entry, rail, start }) =>
              touching(current, { id: entry.number, f: rail.at(now + dt), start }),
            ))
        if (!restoreNear && !field.groups.length) return
        const ships: Sweep[] = [current]
        const targets = new Map<number, { entry: Vessel; session: Session }>()
        for (const { entry, start } of restoreNear ? near : []) {
          const session = host.restore(entry, now + dt)
          ships.push({ id: entry.number, f: required(session.state.f), start })
          targets.set(entry.number, { entry, session })
        }
        const contacts = new Map<number, number>()
        let message = ''
        let rebounds: Released[] | undefined
        resolveContacts(
          ships,
          dt,
          (a, b, speed, release, piece) => {
            if (release) {
              if (piece && field.debug(piece)) state.mode = 'debug'
              if (b === pilot.number) {
                if (piece && release === 'bounce') (rebounds ??= []).push(piece)
                message = 'Debris · contact at ' + speed.toFixed(1) + ' m/s'
                return
              }
              contacts.set(b, speed)
              return
            }
            const id = a === pilot.number ? b : a
            contacts.set(id, Math.max(contacts.get(id) ?? 0, speed))
          },
          {
            owners: stagesNear ? [...field.groups, current] : field.groups,
            refresh: () => {},
            focus: pilot.number,
          },
        )
        const debug =
          state.mode === 'debug' ||
          [...contacts.keys()].some((id) => targets.get(id)?.session.state.mode === 'debug')
        if (!message && !contacts.size) return
        if (debug && rebounds) for (const piece of rebounds) piece.debug = true
        for (const [id, speed] of contacts) {
          const { entry, session } = required(targets.get(id))
          if (debug) state.mode = session.state.mode = 'debug'
          host.commit(entry, session, now + dt, speed)
          message = entry.name + ' · contact at ' + speed.toFixed(1) + ' m/s'
        }
        return message
      },
    }
  }
}
