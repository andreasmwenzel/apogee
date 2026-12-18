import { gearFrequency, stroke } from '../../../src/flight/impact.ts'
export { stroke }
import { contactPoint, restitution, type RigidBody } from '../../../src/flight/impulse.ts'
import { parts, type Part } from '../../../src/vehicle/catalog.ts'

const motor = parts.engine[0],
  tank = parts.tank[3],
  pod = parts.pod[0]
export const fixtures = {
  Lander: [motor, tank, pod],
  Stack: [motor, tank, tank, pod],
  Depot: [tank, tank, tank],
  Scout: [pod],
  Swift: [motor],
  'T-12': [tank],
}
type Kit = keyof typeof fixtures
export const surfaces = { Pad: 0.8, Ice: 0.035, Rock: 1.1 }
export interface Trial {
  a: Kit
  b: Kit | 'Surface'
  surface: keyof typeof surfaces
  gravity: number
  drift: number
  descent: number
  angle: number
  offset: number
  slope: number
  stance: number
  fuel: number
  breakable: boolean
}
const drop: Trial = {
  a: 'Lander',
  b: 'Surface',
  surface: 'Pad',
  gravity: 9.81,
  drift: 3,
  descent: 2,
  angle: 0,
  offset: 0,
  slope: 0,
  stance: 2.5,
  fuel: 20,
  breakable: true,
}
const orbit: Trial = { ...drop, a: 'Scout', b: 'Depot', gravity: 0, drift: 4, descent: 0, fuel: 0 }
export const trials: Record<string, Trial> = {
  'Pad landing': drop,
  'Ice landing': { ...drop, surface: 'Ice' },
  'Tip test': { ...drop, stance: 1.8, drift: 6 },
  Hillside: { ...drop, slope: 12, angle: -5 },
  'Hard drop': { ...drop, descent: 26, drift: 0 },
  'Direct hit': orbit,
  'Glancing hit': { ...orbit, offset: 2 },
  Rupture: { ...orbit, b: 'Stack', drift: 22, offset: -0.8 },
}
export const dt = 1 / 240,
  rad = Math.PI / 180
interface Piece {
  part: Part
  mass: number
  h: number
  gear: boolean
}
export interface Body extends RigidBody {
  label: string
  angle: number
  pieces: Piece[]
  rest: number
}
export function point(body: Body, u: number, v: number) {
  const c = Math.cos(body.angle),
    s = Math.sin(body.angle)
  return { x: body.x + u * c - v * s, y: body.y + v * c + u * s }
}
// One metre radius test discs on a rigid spine. Recenter each fragment
// on its own mass and preserve the old velocity field across the cut.
function assemble(base: Body, pieces: Piece[]): Body {
  const mass = pieces.reduce((m, p) => m + p.mass, 0)
  const h = pieces.reduce((m, p) => m + p.mass * p.h, 0) / mass
  const pos = point(base, 0, h)
  const inertia = pieces.reduce((m, p) => m + p.mass * (0.5 + (p.h - h) ** 2), 0)
  return {
    ...base,
    ...pos,
    mass,
    inertia,
    vx: base.vx - base.spin * (pos.y - base.y),
    vy: base.vy + base.spin * (pos.x - base.x),
    pieces: pieces.map((p) => ({ ...p, h: p.h - h })),
    rest: 0,
  }
}
function fixture(kit: Kit, label: string, t: Trial) {
  const pieces = fixtures[kit].map((part, i) => ({
    part,
    mass: part.dry + (part.slot === 'tank' ? (part.fuel * t.fuel) / 100 : 0),
    h: 2 * i,
    gear: kit === 'Lander' && i === 0,
  }))
  return assemble(
    { label, angle: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, inertia: 0, mass: 0, rest: 0, pieces },
    pieces,
  )
}
export function totals(bodies: Body[]) {
  let px = 0,
    py = 0,
    L = 0,
    K = 0
  for (const b of bodies) {
    px += b.mass * b.vx
    py += b.mass * b.vy
    L += b.mass * (b.x * b.vy - b.y * b.vx) + b.spin * b.inertia
    K += (b.mass * (b.vx ** 2 + b.vy ** 2) + b.inertia * b.spin ** 2) / 2
  }
  return { px, py, L, K }
}
export function probes(b: Body, t: Trial) {
  return b.pieces.flatMap((piece) => {
    const result = [{ ...point(b, 0, piece.h), piece, r: 1, foot: '' }]
    if (piece.gear && t.b === 'Surface')
      for (const side of [-1, 1])
        result.push({
          ...point(b, t.stance * side, piece.h - 1.8),
          piece,
          r: 0.15,
          foot: side === 1 ? 'Right' : 'Left',
        })
    return result
  })
}
interface Hit {
  x: number
  y: number
  time: number
  name: string
  speed: number
  energy: number
  cut: boolean
}
export function chamber(t: Trial) {
  const a = fixture(t.a, 'A', t),
    plane = t.b === 'Surface'
  const nx = -Math.sin(t.slope * rad),
    ny = Math.cos(t.slope * rad)
  a.angle = t.angle * rad
  a.vx = t.drift
  a.vy = -t.descent
  const bodies = [a],
    hits: Hit[] = []
  if (t.b !== 'Surface') {
    const b = fixture(t.b, 'B', t)
    a.x = -6
    b.x = 6
    a.y = t.offset
    b.y = 0
    bodies.push(b)
  } else {
    const clearance = Math.min(...probes(a, t).map((p) => p.x * nx + p.y * ny - p.r))
    a.y += (1 - clearance) / ny
  }
  return { t, nx, ny, plane, bodies, hits, tick: 0, compression: 0 }
}
export type World = ReturnType<typeof chamber>
export const settled = (b: Body) => b.rest >= 120
export function step(w: World) {
  const { t, nx, ny, bodies } = w
  w.tick++
  const constraints: (() => number)[] = [],
    cuts = new Set<Piece>(),
    supported = new Set<Body>()
  for (const b of bodies) {
    if (settled(b)) continue
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.angle += b.spin * dt
    b.vy -= t.gravity * dt
  }
  type Probe = ReturnType<typeof probes>[number]
  function touch(
    a: Body,
    p: Probe,
    b: Body | undefined,
    q: Probe | undefined,
    x: number,
    y: number,
    dx: number,
    dy: number,
    depth: number,
  ) {
    const c = contactPoint(a, b, x, y, dx, dy)
    const soft = !!p.foot && depth < stroke
    if (!b) supported.add(a)
    if (b && (settled(a) || settled(b))) {
      a.rest = 0
      b.rest = 0
    }
    // Two critically damped feet share the flight gear's 10 rad/s rate.
    const omega = gearFrequency(a.mass)
    const k = (a.mass * omega ** 2) / 2,
      damping = a.mass * omega
    const softness = soft ? 1 / (dt * (damping + dt * k)) : 0
    const penetration = Math.max(0, depth - (p.foot ? stroke : 0) - 0.001)
    const target = soft
      ? (depth * k) / (damping + dt * k)
      : Math.max(
          c.closing > 0.5 ? restitution * c.closing : 0,
          b ? 0 : Math.min(0.2, (penetration * 0.15) / dt),
        )
    constraints.push(() => c.solve(target, b ? 0.35 : surfaces[t.surface], softness))
    if (p.foot) w.compression = Math.max(w.compression, Math.min(stroke, depth))
    if (c.closing < 0.5 || (soft && depth > dt * c.closing * 1.1)) return
    const energy = (c.effectiveMass * c.closing ** 2) / 2
    function overload(body: Body, piece: Piece) {
      if (
        !soft &&
        t.breakable &&
        body.pieces.length > 1 &&
        energy > (piece.mass * piece.part.impact ** 2) / 2
      ) {
        cuts.add(piece)
        return true
      }
      return false
    }
    const left = overload(a, p.piece),
      right = b && q ? overload(b, q.piece) : false
    const name =
      (p.foot ? p.foot + ' foot' : a.label + ' ' + p.piece.part.name) +
      ' × ' +
      (b && q ? b.label + ' ' + q.piece.part.name : t.surface)
    w.hits.push({ x, y, time: w.tick * dt, name, speed: c.closing, energy, cut: left || !!right })
  }
  const sets = bodies.map((b) => probes(b, t))
  for (const [i, a] of bodies.entries())
    for (const p of sets[i]) {
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]
        if (settled(a) && settled(b)) continue
        for (const q of sets[j]) {
          if (p.foot || q.foot) continue
          const dx = p.x - q.x,
            dy = p.y - q.y,
            d = Math.hypot(dx, dy)
          if (d < 2) touch(a, p, b, q, (p.x + q.x) / 2, (p.y + q.y) / 2, dx / (d || 1), d ? dy / d : 1, 2 - d)
        }
      }
    }
  // Gather support after pair contacts have woken any sleeping debris.
  if (w.plane)
    for (const [i, a] of bodies.entries()) {
      if (settled(a)) continue
      for (const p of sets[i]) {
        const depth = p.r - p.x * nx - p.y * ny
        if (depth >= 0)
          touch(a, p, undefined, undefined, p.x - nx * (p.r - depth), p.y - ny * (p.r - depth), nx, ny, depth)
      }
    }
  // Symmetric hard stops need more iterations than a single impact.
  // Stop when the largest velocity correction is negligible.
  for (let i = 0; i < 96; i++) {
    let change = 0
    for (const solve of constraints) change = Math.max(change, solve())
    if (change < 1e-10) break
  }
  for (const b of bodies) {
    if (settled(b)) continue
    if (supported.has(b) && t.gravity > 0 && Math.hypot(b.vx, b.vy, b.spin * 4) < 0.002) {
      if (++b.rest >= 120) b.vx = b.vy = b.spin = 0
    } else b.rest = 0
  }
  if (cuts.size) {
    const fragments = bodies.flatMap((b) => {
      if (!b.pieces.some((p) => cuts.has(p))) return [b]
      const groups: Piece[][] = []
      for (const p of b.pieces) {
        const last = groups.at(-1)
        if (!last || cuts.has(p) || cuts.has(last[0])) groups.push([p])
        else last.push(p)
      }
      return groups.map((g, i) => assemble({ ...b, label: b.label + (i + 1) }, g))
    })
    bodies.splice(0, bodies.length, ...fragments)
  }
}
