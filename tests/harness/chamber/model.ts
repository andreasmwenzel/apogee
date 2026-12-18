import { crushLine } from '../../../src/flight/crush.ts'
import {
  stroke,
  contactStep as dt,
  drift,
  feet,
  legReadings,
  point,
  advanceGear,
  friction as surfaces,
} from '../../../src/flight/landing.ts'
import { separate, stack, type Assembly as Body } from './sections.ts'
import { parts } from '../../../src/vehicle/catalog.ts'
import { collisions } from './contacts.ts'
import { probes, nextStrike } from './sweep-contact.ts'
export { stroke, dt, surfaces, point, probes }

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
  stance: 3.2,
  fuel: 20,
  breakable: true,
}
const orbit: Trial = { ...drop, a: 'Scout', b: 'Depot', gravity: 0, drift: 4, descent: 0, fuel: 0 }
export const trials: Record<string, Trial> = {
  'Pad landing': drop,
  'Ice landing': { ...drop, surface: 'Ice' },
  'Tip test': { ...drop, stance: 1.8, drift: 6 },
  Hillside: { ...drop, slope: 12, angle: -5 },
  'Side load': { ...drop, drift: 6, descent: 12 },
  'Hard drop': { ...drop, descent: 26, drift: 0 },
  'Direct hit': orbit,
  'Glancing hit': { ...orbit, offset: 4.95 },
  Rupture: { ...orbit, b: 'Stack', drift: 22, offset: -2.2 },
}

export const rad = Math.PI / 180
function fixture(kit: Kit, label: string, t: Trial) {
  return stack(fixtures[kit], label, t.fuel)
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
interface Hit {
  x: number
  y: number
  time: number
  name: string
  speed: number
  energy: number
  ratio?: number
  mode?: string
  cut: boolean
}
export function chamber(t: Trial, interval = dt) {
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
  }

  const stance = { height: a.pieces[0].size / 2 - a.pieces[0].h, halfWidth: t.stance, offset: 0 }
  const gear = plane && t.a === 'Lander' && Math.cos(a.angle - t.slope * rad) > 0.7
  if (plane) {
    const clearance = gear
      ? Math.min(...feet(a, stance).map((p) => p.x * nx + p.y * ny))
      : Math.min(...probes(a).map((p) => p.x * nx + p.y * ny - p.r))
    a.y += (1 - clearance) / ny
  }
  return {
    t,
    nx,
    ny,
    plane,
    grip: surfaces[t.surface],
    bodies,
    hits,
    interval,
    tick: 0,
    compression: 0,
    gear,
    stance,
    legs: legReadings(),
    result: '',
    peak: { name: '', ratio: 0, axial: 0, shear: 0, bend: 0, mode: '', force: 0 },
  }
}
export type World = ReturnType<typeof chamber>
export const settled = (b: Body) => b.rest >= 120
export function step(w: World) {
  w.tick++
  const { t, bodies, legs, stance, interval: dt } = w
  if (bodies.every(settled)) return
  if (w.gear) {
    const b = bodies[0]
    const { contacts, result } = advanceGear(b, stance, w, t.gravity, dt, legs)
    for (const c of contacts) {
      if (c.contact.closing < 0.5 || (c.depth > dt * c.contact.closing * 1.1 && c.depth < stroke)) continue
      w.hits.push({
        x: c.x,
        y: c.y,
        time: w.tick * dt,
        name: c.side + ' foot × ' + t.surface,
        speed: c.contact.closing,
        energy: (c.contact.effectiveMass * c.contact.closing ** 2) / 2,
        cut: false,
      })
    }
    w.compression = Math.max(legs.left, legs.right)
    w.result = result ?? ''
    if (!w.result) return
    if (w.result === 'Settled') {
      b.rest = 120
      b.vx = b.vy = b.spin = 0
      return
    }
    w.gear = false
    if (t.breakable && (w.result === 'Side load' || w.result === 'Bottomed out')) {
      const line = crushLine(Math.hypot(w.result === 'Side load' ? b.vy : legs.residual, b.vx))
      const cuts = new Set<(typeof b.pieces)[number]>()
      for (const piece of b.pieces.slice(0, -1)) {
        if (!line.fails(piece.part.impact)) break
        cuts.add(piece)
        w.hits.push({
          ...point(b, 0, piece.h),
          time: w.tick * dt,
          name: piece.part.name + ' mount',
          speed: line.speed,
          energy: (b.mass * line.speed ** 2) / 2,
          cut: true,
        })
        line.absorb(piece.part.impact)
      }
      w.bodies = separate(b, cuts)
    }
    return
  }
  // Bound the work of a cascade. Resolve any remaining overlaps at tick end.
  let remaining = dt
  for (let event = 0; remaining > 0; event++) {
    const interval = w.plane || event >= 12 ? remaining : nextStrike(w.bodies, remaining)
    for (const b of w.bodies) if (!settled(b)) drift(b, t.gravity, interval)
    remaining -= interval
    const cuts = collisions(w, w.tick * dt - remaining)
    if (cuts.size) w.bodies = w.bodies.flatMap((b) => separate(b, cuts))
  }
}
