import type { AtlasFlight } from '../worlds/types.ts'
import type { Vector } from '../world/ephemeris.ts'
import { clamp, position, tau } from '../flight/orbital-math.ts'
import { system } from '../world/system.ts'

// The common calendar. Every world shares these planets, with phases measured from the Unix epoch.
export const bodies = system(1, true, 0)

export type Outcome = 'success' | 'active' | 'lost' | 'ended'
export interface Track {
  flight: AtlasFlight
  samples: AtlasFlight['samples']
  start: number
  end: number
  outcome: Outcome
  visited: number[]
  // Arrivals in another sphere of influence, as world time and body.
  arrivals: { t: number; body: number }[]
}
export interface Place extends Vector {
  body: number
  // The ship could have circled the body since the last sample, so this is only an estimate.
  gap: boolean
}
export interface Filter {
  outcome: Outcome | 'all'
  destination: string
  world: string
  query: string
}

function outcomeOf({ status, target }: AtlasFlight, visited: number[]): Outcome {
  if (status === 'lost') return 'lost'
  if (status === 'flying') return 'active'
  const reached = target == null || visited.includes(target)
  if (status === 'orbit') return reached ? 'success' : 'active'
  if (status === 'landed' || status === 'docked') return reached ? 'success' : 'ended'
  return target != null && reached ? 'success' : 'ended'
}

export function prepare(flights: AtlasFlight[]): Track[] {
  // A private branch may be visible without its parent. Only trim the shared
  // departure if the original is available in this atlas.
  const originals = new Set(flights.map((f) => f.id))
  return flights
    .filter((flight) => Number.isFinite(flight.launch))
    .map((flight) => {
      let last = -Infinity
      const samples = flight.samples.filter((sample) => {
        if (!sample.every(Number.isFinite) || !bodies[sample[1]] || sample[0] < last) return false
        last = sample[0]
        return true
      })
      const shared = flight.source && originals.has(flight.source) ? flight.fork : undefined
      const path = shared == null ? samples : samples.filter(([t]) => flight.launch + t >= shared - 1e-6)
      const arrivals = path.flatMap(([t, body], i) =>
        i && body !== path[i - 1][1] ? [{ t: flight.launch + t, body }] : [],
      )
      const visited = [...new Set(samples.map(([, body]) => body))]
      return {
        flight,
        samples: path,
        arrivals,
        visited,
        start: shared ?? flight.launch + (samples[0]?.[0] ?? 0),
        end: flight.launch + (samples.at(-1)?.[0] ?? 0),
        outcome: outcomeOf(flight, visited),
      }
    })
    .filter((t) => !t.flight.source || !originals.has(t.flight.source) || t.end > t.start)
    .sort((a, b) => a.start - b.start)
}

export function matches({ flight, outcome }: Track, filter: Filter) {
  const query = filter.query.trim().toLowerCase()
  return (
    (filter.outcome === 'all' || filter.outcome === outcome) &&
    (!filter.destination || filter.destination === String(flight.target ?? 'open')) &&
    (!filter.world || filter.world === flight.world) &&
    (!query || (flight.name + ' ' + flight.world).toLowerCase().includes(query))
  )
}

export function lineage(id: number) {
  const chain = [id]
  for (let b = bodies[id]; b.parent != null; b = bodies[b.parent]) chain.push(b.parent)
  return chain
}
export const planetOf = (id: number) => lineage(id).at(-2) ?? 0
function common(a: number, b: number) {
  const chain = lineage(b)
  return lineage(a).find((id) => chain.includes(id)) ?? 0
}

// Position of one body as seen from another at a world time.
export function separation(id: number, from: number, t: number): Vector {
  const d = { x: 0, y: 0, z: 0 }
  if (id === from) return d
  const shared = common(id, from)
  for (const [start, sign] of [
    [id, 1],
    [from, -1],
  ])
    for (const step of lineage(start)) {
      if (step === shared) break
      const p = position(bodies[step], t)
      d.x += sign * p.x
      d.y += sign * p.y
    }
  return d
}

function segmentAt(samples: Track['samples'], elapsed: number) {
  let lo = 0,
    hi = samples.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (samples[mid][0] <= elapsed) lo = mid
    else hi = mid
  }
  return lo
}

// Prepare one recorded interval for interpolation around the smallest body containing both ends.
function segment(track: Track, i: number) {
  const a = track.samples[i],
    b = track.samples[i + 1]
  const body = common(a[1], b[1]),
    dt = b[0] - a[0]
  const [p, q] = [a, b].map(([t, id, x, y, z]) => {
    const d = separation(id, body, track.flight.launch + t)
    return { x: x + d.x, y: y + d.y, z: z + d.z }
  })
  const pr = Math.hypot(p.x, p.y, p.z),
    qr = Math.hypot(q.x, q.y, q.z)
  const angle = pr && qr ? Math.acos(clamp((p.x * q.x + p.y * q.y + p.z * q.z) / (pr * qr), -1, 1)) : 0
  const { mu, R } = bodies[body]
  const gap = Math.min(pr, qr) > R * 1.01 && dt > Math.PI * Math.sqrt(((pr + qr) / 2) ** 3 / mu)
  function at(u: number): Place {
    let f = 1 - u,
      g = u
    // Turn around the body instead of cutting through it. Opposite points have no unique arc.
    if (angle > 1e-5 && angle < Math.PI - 1e-3) {
      const r = pr + (qr - pr) * u
      f = (r / pr) * (Math.sin((1 - u) * angle) / Math.sin(angle))
      g = (r / qr) * (Math.sin(u * angle) / Math.sin(angle))
    }
    return { body, gap, x: f * p.x + g * q.x, y: f * p.y + g * q.y, z: f * p.z + g * q.z }
  }
  return { body, angle, dt, gap, at }
}

// Before ignition there is no ship. Afterward it stays where it was last recorded, relative to its body.
export function locate(track: Track, t: number): Place | null {
  const { samples, flight } = track
  if (!samples.length || t < track.start) return null
  if (t >= track.end || samples.length === 1) {
    const [, body, x, y, z] = samples[samples.length - 1]
    return { body, x, y, z, gap: false }
  }
  const elapsed = t - flight.launch,
    i = segmentAt(samples, elapsed),
    s = segment(track, i)
  return s.at(s.dt ? clamp((elapsed - samples[i][0]) / s.dt) : 1)
}

export interface Path {
  // World time and position relative to the focused body. Four numbers per point.
  points: Float64Array
  // Style of the line leading to each point.
  lines: Uint8Array
  center: Vector
  radius: number
}
export const line = { none: 0, solid: 1, gap: 2 } as const

// Trace a flight in a focused body's moving frame. Using each body's position at the time of the
// sample keeps the curve continuous when the ship enters another sphere of influence.
export function trace(track: Track, focus: number): Path {
  const points: number[] = [],
    lines: number[] = []
  const shown = (id: number) => !focus || !id || planetOf(id) === planetOf(focus)
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  function add(t: number, p: Place, style: number) {
    const d = separation(p.body, focus, t)
    const v = [p.x + d.x, p.y + d.y, p.z + d.z]
    points.push(t, ...v)
    lines.push(style)
    if (!shown(p.body)) return
    v.forEach((n, k) => {
      min[k] = Math.min(min[k], n)
      max[k] = Math.max(max[k], n)
    })
  }
  const first = locate(track, track.start)
  if (first) add(track.start, first, line.none)
  for (let i = 0; i + 1 < track.samples.length; i++) {
    const s = segment(track, i),
      from = track.flight.launch + track.samples[i][0]
    const shared = common(s.body, focus)
    const turning = [s.body, focus].flatMap((id) => {
      const chain = lineage(id)
      return chain.slice(0, chain.indexOf(shared))
    })
    const rate = turning.reduce((sum, id) => sum + bodies[id].rate, 0)
    // A ship parked on a moon for months would fill the planet's frame with loops.
    const looped = rate * s.dt > tau * 6
    const steps = looped ? 1 : Math.max(1, Math.ceil(Math.max(s.angle, rate * s.dt) / 0.07))
    const style = !shown(s.body) || looped ? line.none : s.gap ? line.gap : line.solid
    for (let n = 1; n <= steps; n++) add(from + (s.dt * n) / steps, s.at(n / steps), style)
  }
  const empty = !Number.isFinite(min[0])
  const [x, y, z] = empty ? [0, 0, 0] : min.map((n, k) => (n + max[k]) / 2)
  const radius = empty ? 0 : Math.hypot(max[0] - x, max[1] - y, max[2] - z)
  return { points: Float64Array.from(points), lines: Uint8Array.from(lines), center: { x, y, z }, radius }
}

// The smallest frame containing the whole flight.
export const homeFrame = ({ visited }: Track) =>
  visited.length ? visited.reduce((shared, id) => common(shared, id)) : 0

// Flights aloft in each slice of the calendar.
export function density(tracks: Track[], from: number, to: number, bins: number) {
  const count = Array.from({ length: bins }, () => 0)
  for (const { start, end } of tracks) {
    if (end < from || start > to) continue
    const bin = (t: number) => clamp(Math.floor(((t - from) / (to - from)) * bins), 0, bins - 1)
    for (let i = bin(start); i <= bin(end); i++) count[i]++
  }
  return count
}

// Split a replay between elapsed time and recorded detail so a short ascent
// remains visible at the start of a long transfer.
function pace(track: Track, t: number) {
  const { samples } = track
  const i = segmentAt(samples, t - track.flight.launch),
    dt = samples[i + 1][0] - samples[i][0]
  const share =
    0.5 / Math.max(1, track.end - track.start) + 0.5 / (Math.max(dt, 0.001) * (samples.length - 1))
  return { rate: 1 / (24 * share), until: track.flight.launch + samples[i + 1][0] }
}

export interface Playback {
  speed: number | 'auto'
  skip: boolean
  to: number
  lead?: Track
}
// Advance the shared calendar. Skipping a quiet stretch lands exactly on the next ignition.
export function advance(tracks: Track[], from: number, seconds: number, options: Playback) {
  const { speed, skip, to, lead } = options
  let t = from,
    left = seconds
  for (let n = 0; n < 64 && left > 1e-9 && t < to; n++) {
    const aloft = tracks.filter((track) => track.start <= t && t < track.end)
    const next = tracks.reduce((soonest, { start }) => (start > t ? Math.min(soonest, start) : soonest), to)
    if (!aloft.length && skip) {
      t = next
      if (speed !== 'auto') continue
      // Hold the new launch for a frame before it starts moving.
      break
    }
    if (speed !== 'auto') {
      t += speed * left
      break
    }
    const paced = lead && aloft.includes(lead) ? [lead] : aloft
    const { rate, until } = paced.length
      ? paced.map((track) => pace(track, t)).reduce((slow, p) => (p.rate < slow.rate ? p : slow))
      : { rate: (to - from) / 24 || 1, until: next }
    const step = Math.min(rate * left, Math.max(until - t, 1e-3), Math.max(next - t, 1e-3))
    t += step
    left -= step / rate
  }
  return Math.min(t, to)
}
