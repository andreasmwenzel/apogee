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
export function estimate(s: Track, time: number, previous?: Track, silenceMs = 0) {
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
    // Prediction stops at 500 ms, but a stalled connection keeps aging.
    stale: age > 0.5 || silenceMs > 500,
  }
}
export function distance(a: Pick<Track, 'x' | 'y' | 'z'>, b: Pick<Track, 'x' | 'y' | 'z'>) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
export function blocker(pilots: Pilot[], tick: number) {
  const active = pilots.filter((p) => !p.f.end && !p.f.landed)
  for (const { f, id } of active) {
    const state = measure(f)
    if (horizon(f, state) <= railsMinimum && state.alt > f.b.H + 1000) return 'P' + id + ' · orbital boundary'
  }
  for (const { f, id } of active) {
    if (f.throttle || f.thrust) return 'P' + id + ' · thrust'
    if (railsLimit(f) < 10) return 'P' + id + ' · atmosphere or low orbit'
    for (const other of active)
      if (
        other.id < id &&
        f.b.id === other.f.b.id &&
        distance(f, other.f) < 100 + dt * Math.hypot(f.vx - other.f.vx, f.vy - other.f.vy, f.vz - other.f.vz)
      )
        return 'P' + id + ' · proximity'
  }
  for (const p of pilots)
    if (p.pauseAt !== undefined && p.pauseAt <= (tick + 1) * dt + 1e-8) return 'P' + p.id + ' · maneuver'
  return ''
}
