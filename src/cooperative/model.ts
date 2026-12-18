import { encounter } from '../flight/encounter.ts'
import type { RoomDebris } from './debris.ts'
import type { Design } from '../vehicle/parts.ts'
import { measure, start, type Flight } from '../flight/sim.ts'
import { horizon, railsLimit, railsMinimum } from '../flight/warp.ts'
export type Pilot = { vessel: number; id: number; f: Flight; pauseAt?: number }
export const dt = 1 / 60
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
export function estimate(s: Track, time: number, previous?: Track, silenceMs = 0, rate = 1) {
  // At 50× a normal 30 Hz packet interval spans 1.67 simulated seconds.
  // Allow three such intervals before freezing a remote pose.
  const horizon = Math.max(0.5, rate / 10)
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
    s.t - previous.t <= horizon
      ? previous
      : s
  const age = s.frozen ? 0 : Math.max(0, time - s.t)
  const h = Math.min(age, horizon)
  const scale = before === s ? 0 : (h * h) / (2 * (s.t - before.t))
  return {
    ...s,
    x: s.x + s.vx * h + (s.vx - before.vx) * scale,
    y: s.y + s.vy * h + (s.vy - before.vy) * scale,
    z: s.z + s.vz * h + (s.vz - before.vz) * scale,
    pitch: s.pitch + s.rate * h,
    // Socket silence is measured in wall time, regardless of warp.
    stale: age > horizon || silenceMs > 500,
  }
}
export function distance(a: Pick<Track, 'x' | 'y' | 'z'>, b: Pick<Track, 'x' | 'y' | 'z'>) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
export function blocker(pilots: Pilot[], tick: number, debris?: RoomDebris, rate = 10) {
  const active = pilots.filter((p) => !p.f.end && !p.f.landed)
  for (const { f, id } of active) {
    const state = measure(f)
    if (horizon(f, state) <= railsMinimum && state.alt > f.b.H + 1000) return 'P' + id + ' · orbital boundary'
  }
  for (const { f, id } of active) {
    if (f.throttle || f.thrust) return 'P' + id + ' · thrust'
    if (railsLimit(f) < rate) return 'P' + id + ' · atmosphere or low orbit'
  }
  const risk = encounter(pilots, debris?.obstacles())
  if (risk) return risk
  for (const p of pilots)
    if (p.pauseAt !== undefined && p.pauseAt <= (tick + 1) * dt + 1e-8) return 'P' + p.id + ' · maneuver'
  return ''
}
