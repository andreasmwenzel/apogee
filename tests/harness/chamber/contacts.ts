import { contactPoint, restitution } from '../../../src/flight/impulse.ts'
import { converge, point } from '../../../src/flight/landing.ts'
import type { Assembly, Section } from './sections.ts'
import { jointLoads, budgets, type Push } from './fracture.ts'
import type { World } from './model.ts'

// A row of overlapping probes spans the compiled part. Rounded ends
// keep glancing contacts continuous at the joints.
export function probes(b: Assembly) {
  return b.pieces.flatMap((piece) => {
    const r = Math.min(1.04, piece.size / 2)
    const span = piece.size - 2 * r
    const n = 2 * Math.ceil(span / (2 * r))
    return Array.from({ length: n + 1 }, (_, i) => ({
      ...point(b, 0, piece.h - span / 2 + (i * span) / (n || 1)),
      piece,
      r,
    }))
  })
}
type Probe = ReturnType<typeof probes>[number]

// Before the first hit, the fixtures translate under identical gravity.
// Solve the relative ray against each summed probe radius. This avoids
// activating several neighboring probes just because one tick ran long.
export function firstStrike(a: Assembly, b: Assembly, dt: number) {
  const vx = a.vx - b.vx,
    vy = a.vy - b.vy
  const speed2 = vx * vx + vy * vy
  if (!speed2) return dt
  const target = probes(b)
  let first = dt
  for (const p of probes(a))
    for (const q of target) {
      const x = p.x - q.x,
        y = p.y - q.y
      const approach = -(x * vx + y * vy)
      if (approach <= 0) continue
      const gap = x * x + y * y - (p.r + q.r) ** 2
      const disc = approach * approach - speed2 * gap
      if (disc >= 0) first = Math.min(first, Math.max(0, gap / (approach + Math.sqrt(disc))))
    }
  return first
}

export function collisions(w: World, time: number) {
  const { bodies, nx, ny, interval: dt } = w
  const pairs: [Assembly, Assembly][] = []
  const sets = bodies.map(probes)
  const constraints: (() => number)[] = [],
    collect: (() => void)[] = []
  const supported = new Set<Assembly>(),
    cuts = new Set<Section>()
  // Several overlapping probes can represent the same pair of parts.
  // Report the fastest closing point once, while solving every constraint.
  const strikes = new Map<Section, Map<Section | undefined, World['hits'][number]>>()
  const before = bodies.map((b) => ({ ...b }))
  const pushes = new Map<Assembly, Push[]>()
  function add(b: Assembly, piece: Section, x: number, y: number, px: number, py: number) {
    const list = pushes.get(b) ?? []
    list.push({ piece, x, y, moment: (px - b.x) * y - (py - b.y) * x })
    pushes.set(b, list)
  }
  function touch(
    a: Assembly,
    p: Probe,
    b: Assembly | undefined,
    q: Probe | undefined,
    x: number,
    y: number,
    dx: number,
    dy: number,
    depth: number,
  ) {
    const c = contactPoint(a, b, x, y, dx, dy)
    if (!b) supported.add(a)
    else if (a.rest >= 120 || b.rest >= 120) a.rest = b.rest = 0
    const target = Math.max(
      c.closing > 0.5 ? restitution * c.closing : 0,
      b ? 0 : Math.min(0.2, (Math.max(0, depth - 0.001) * 0.15) / dt),
    )
    constraints.push(() => c.solve(target, b ? 0.35 : w.grip))
    collect.push(() => {
      const j = c.impulse(),
        k = c.frictionImpulse()
      if (!j) return
      const u = j * dx - k * dy,
        v = j * dy + k * dx
      add(a, p.piece, u, v, x, y)
      if (b && q) {
        add(b, q.piece, -u, -v, x, y)
        pairs.push([a, b])
      }
      if (c.closing < 0.5) return
      const name =
        a.label + ' ' + p.piece.part.name + ' × ' + (b && q ? b.label + ' ' + q.piece.part.name : w.t.surface)
      const row = strikes.get(p.piece) ?? new Map<Section | undefined, World['hits'][number]>()
      strikes.set(p.piece, row)
      if ((row.get(q?.piece)?.speed ?? 0) >= c.closing) return
      row.set(q?.piece, {
        x,
        y,
        time,
        name,
        speed: c.closing,
        energy: (c.effectiveMass * c.closing ** 2) / 2,
        cut: false,
      })
    })
  }
  for (const [i, a] of bodies.entries())
    for (const p of sets[i]) {
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]
        if (a.rest >= 120 && b.rest >= 120) continue
        for (const q of sets[j]) {
          const dx = p.x - q.x,
            dy = p.y - q.y,
            d = Math.hypot(dx, dy)
          if (d <= p.r + q.r + 1e-9) {
            const ux = dx / (d || 1),
              uy = d ? dy / d : 1
            const arm = (d + p.r - q.r) / 2
            touch(a, p, b, q, p.x - arm * ux, p.y - arm * uy, ux, uy, p.r + q.r - d)
          }
        }
      }
    }
  if (w.plane)
    for (const [i, a] of bodies.entries()) {
      if (a.rest >= 120) continue
      for (const p of sets[i]) {
        const depth = p.r - p.x * nx - p.y * ny
        if (depth >= 0)
          touch(a, p, undefined, undefined, p.x - nx * (p.r - depth), p.y - ny * (p.r - depth), nx, ny, depth)
      }
    }
  if (!constraints.length) return cuts
  converge(constraints)
  for (const read of collect) read()
  for (const row of strikes.values()) w.hits.push(...row.values())
  const accounts = budgets(bodies, before, pairs)
  const candidates = []
  for (const [i, b] of bodies.entries()) {
    if (b.rest >= 120) continue
    if (supported.has(b) && w.t.gravity > 0 && Math.hypot(b.vx, b.vy, b.spin * 4) < 0.002) {
      if (++b.rest >= 120) b.vx = b.vy = b.spin = 0
    } else b.rest = 0
    const forces = pushes.get(b)
    if (!forces) continue
    for (const load of jointLoads(b, before[i], forces)) {
      const { lower, upper, ratio } = load
      const name = b.label + ' ' + lower.part.name + ' / ' + upper.part.name
      const { axial, shear, bend, mode, force } = load
      if (ratio > w.peak.ratio) w.peak = { ratio, name, axial, shear, bend, mode, force }
      if (w.t.breakable && ratio > 1) candidates.push({ b, name, load, account: accounts[i] })
    }
  }
  for (const { b, name, load, account } of candidates.sort((a, b) => b.load.ratio - a.load.ratio)) {
    if (account.remaining < load.work) continue
    account.remaining -= load.work
    cuts.add(load.lower)
    w.hits.push({
      ...point(b, 0, load.h),
      time,
      name,
      ratio: load.ratio,
      mode: load.mode,
      cut: true,
      speed: 0,
      energy: load.work,
    })
  }
  return cuts
}
