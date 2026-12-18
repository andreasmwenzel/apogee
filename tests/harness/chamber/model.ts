import { crushLine } from '../../../src/flight/crush.ts'
import {
  stroke,
  contactStep as dt,
  drift,
  feet,
  legReadings,
  point,
  support,
  friction as surfaces,
  outcome,
} from '../../../src/flight/landing.ts'
import { separate, stack, type Assembly as Body } from '../../../src/flight/sections.ts'
import { parts } from '../../../src/vehicle/catalog.ts'
import { collisions, probes } from './contacts.ts'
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
    tick: 0,
    compression: 0,
    gear,
    stance,
    legs: legReadings(),
    result: '',
    peak: { name: '', ratio: 0, axial: 0, shear: 0 },
  }
}
export type World = ReturnType<typeof chamber>
export const settled = (b: Body) => b.rest >= 120
export function step(w: World) {
  w.tick++
  const { t, bodies, legs, stance } = w
  if (bodies.every(settled)) return
  for (const b of bodies) if (!settled(b)) drift(b, t.gravity, dt)
  if (w.gear) {
    const b = bodies[0]
    const contacts = support(b, stance, w, dt, legs)
    for (const c of contacts) {
      if (c.c.closing < 0.5 || (c.depth > dt * c.c.closing * 1.1 && c.depth < stroke)) continue
      w.hits.push({
        x: c.x,
        y: c.y,
        time: w.tick * dt,
        name: c.side + ' foot × ' + t.surface,
        speed: c.c.closing,
        energy: (c.c.effectiveMass * c.c.closing ** 2) / 2,
        cut: false,
      })
    }
    w.compression = Math.max(legs.left, legs.right)
    w.result = outcome(b, w, legs) ?? ''
    if (!w.result) return
    if (w.result === 'Settled') {
      b.rest = 120
      b.vx = b.vy = b.spin = 0
      return
    }
    w.gear = false
    if (t.breakable && w.result === 'Bottomed out') {
      const line = crushLine(Math.hypot(legs.residual, b.vx))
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
  const cuts = collisions(w)
  if (cuts.size) w.bodies = bodies.flatMap((b) => separate(b, cuts))
}
