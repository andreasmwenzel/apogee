import type { Design } from '../vehicle/parts.ts'
import { terrainAt } from '../world/surface.ts'
import { measure, stage, start, step, system, type Flight, type FlightExperiment } from '../flight/sim.ts'
import { horizon, railsLimit, railsMinimum } from '../flight/warp.ts'
import { rotateLanded } from '../flight/rotation.ts'
import { design } from '../vehicle/parts.ts'

export const switches = ['noAirForces', 'noFinResponse', 'noEntryHeat', 'noExternalHeat'] as const
export type Switch = (typeof switches)[number]
export type Input = { seq: number; steer: number; throttle: number; stage: boolean }
export type Pilot = { vessel: number; id: number; f: Flight; steer: number; ack: number; pauseAt?: number }
export const dt = 1 / 60
export function pilot(id: number, orbit = false): Pilot {
  const f = start(system(), 2, design())
  if (orbit) {
    Object.assign(f, {
      x: 0,
      y: f.b.R + 200000,
      z: 0,
      vy: 0,
      vz: 0,
      throttle: 0,
      orbit: true,
      phase: 'In orbit',
    })
    f.vx = measure(f).circular
    // Offset circular orbits along-track.
    const a = (id * 500) / f.y
    f.x = f.y * Math.sin(a)
    f.y *= Math.cos(a)
    f.vy = -f.vx * Math.sin(a)
    f.vx *= Math.cos(a)
  } else {
    rotateLanded(f, (id * 50) / (f.b.R * f.b.spin))
    const h = terrainAt(f.b, measure(f), 0) + 1
    f.x *= 1 + h / f.b.R
    f.y *= 1 + h / f.b.R
    rotateLanded(f, 0)
  }
  return { id, vessel: id, f, steer: 0, ack: 0 }
}
export function apply(p: Pilot, i: Input) {
  if (
    !Number.isSafeInteger(i.seq) ||
    i.seq <= p.ack ||
    ![-1, 0, 1].includes(i.steer) ||
    !Number.isFinite(i.throttle) ||
    i.throttle < 0 ||
    i.throttle > 1 ||
    typeof i.stage !== 'boolean'
  )
    return
  p.ack = i.seq
  if (p.f.end || p.f.landed) return
  p.steer = i.steer
  p.f.throttle = i.throttle
  if (i.stage) stage(p.f)
}
export function advance(p: Pilot, options: FlightExperiment) {
  if (!p.f.end && !p.f.landed) step(p.f, dt, p.steer, 0, 0, undefined, options)
}
export function track({ f, id, vessel }: Pilot) {
  const { x, y, z, vx, vy, vz, pitch, rate, t } = f
  return {
    id,
    vessel,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    pitch,
    yaw: f.yaw || undefined,
    bank: f.bank || undefined,
    rate,
    t,
    body: f.b.id,
    power: f.thrust ? f.throttle : undefined,
    gear: f.gear || undefined,
    landed: f.landed || undefined,
    packs: f.chute ? f.chutes.map((p) => ({ ...p })) : undefined,
    stages: f.stages.length,
    fins: f.finLosses?.length ?? 0,
    status: f.end || (f.landed ? 'Landed' : f.phase),
    frozen: f.end || f.landed ? true : undefined,
  }
}
export type Track = ReturnType<typeof track>
// An impact can leave just a pod. Such a hull has no propulsion stack
// to compile. Only its visual pose and equipment are needed.
export function visualFlight(
  bodies: Flight['bodies'],
  shape: { design: Design; capsule: boolean },
  t?: Track,
) {
  const f = start(bodies, t?.body ?? 2, shape.design, shape.capsule)
  f.capsule = shape.capsule
  if (t) f.stages = f.stages.slice(-t.stages)
  else f.thrust = f.throttle = 0
  return f
}
export function estimate(s: Track, time: number, previous?: Track) {
  // Discard velocity history after discontinuities. No second flight model.
  const before =
    previous &&
    previous.id === s.id &&
    previous.vessel === s.vessel &&
    previous.body === s.body &&
    previous.stages === s.stages &&
    previous.fins === s.fins &&
    previous.status === s.status &&
    previous.t < s.t &&
    s.t - previous.t <= 0.5
      ? previous
      : s
  const age = s.frozen ? 0 : Math.max(0, time - s.t)
  const h = Math.min(age, 0.5)
  const scale = before === s ? 0 : (h * h) / (2 * (s.t - before.t))
  return {
    ...s,
    x: s.x + s.vx * h + (s.vx - before.vx) * scale,
    y: s.y + s.vy * h + (s.vy - before.vy) * scale,
    z: s.z + s.vz * h + (s.vz - before.vz) * scale,
    pitch: s.pitch + s.rate * h,
    stale: age > 0.5,
  }
}
export function distance(a: Pick<Track, 'x' | 'y' | 'z'>, b: Pick<Track, 'x' | 'y' | 'z'>) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
export class Mission {
  pilots = new Map<number, Pilot>()
  tick = 0
  rate = 1
  reason = ''
  running = false
  options: FlightExperiment = {}
  reset(orbit: boolean, disabled: Switch[]) {
    this.tick = 0
    this.rate = 1
    this.reason = ''
    this.running = true
    this.options = Object.fromEntries(switches.filter((k) => disabled.includes(k)).map((k) => [k, true]))
    for (const id of this.pilots.keys()) this.pilots.set(id, pilot(id, orbit))
  }
  // The lab repeats real physics even at 10x. Check the whole fleet before
  // every tick, so a frame change never waits for a packet or a display frame.
  blocker() {
    const active = [...this.pilots.values()].filter((p) => !p.f.end && !p.f.landed)
    for (const { f, id } of active)
      if (horizon(f, measure(f)) <= railsMinimum && measure(f).alt > f.b.H + 1000)
        return 'P' + id + ' · orbital boundary'
    for (const { f, id } of active) {
      if (f.throttle || f.thrust) return 'P' + id + ' · thrust'
      if (railsLimit(f) < 10) return 'P' + id + ' · atmosphere or low orbit'
      for (const other of active)
        if (
          other.id < id &&
          f.b.id === other.f.b.id &&
          distance(f, other.f) <
            100 + dt * Math.hypot(f.vx - other.f.vx, f.vy - other.f.vy, f.vz - other.f.vz)
        )
          return 'P' + id + ' · proximity'
    }
    for (const p of this.pilots.values())
      if (p.pauseAt !== undefined && p.pauseAt <= (this.tick + 1) * dt + 1e-8)
        return 'P' + p.id + ' · maneuver'
    return ''
  }
  frame(integrate: typeof advance = advance, afterTick?: () => void) {
    if (!this.running) return
    for (let i = 0; i < this.rate; i++) {
      if (this.rate > 4) {
        this.reason = this.blocker()
        if (this.reason) {
          this.rate = 1
          if (i) return
        }
      }
      for (const p of this.pilots.values()) {
        integrate(p, this.options)
        if (p.pauseAt !== undefined && (this.tick + 1) * dt + 1e-8 >= p.pauseAt) {
          delete p.pauseAt
          this.rate = 1
          this.reason = 'P' + p.id + ' · maneuver'
        }
      }
      this.tick++
      afterTick?.()
    }
  }
}
