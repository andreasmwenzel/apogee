import type { Flight, Measurement, OrbitalState } from './sim.ts'
// Lagrange f and g coefficients for elliptic drift. Solve for the change
// in eccentric anomaly directly so circular orbits need no periapsis axis.
export function drift(f: Flight, m: Measurement, dt: number) {
  const a = f.b.R + (m.ap + m.pe) * 0.5
  const n = Math.sqrt(f.b.mu / a ** 3)
  const ec = 1 - m.r / a,
    es = (m.r * m.vr) / (n * a * a)
  let u = (n * dt * a) / m.r
  for (let i = 0; i < 12; i++) {
    const du =
      (u - ec * Math.sin(u) + es * 2 * Math.sin(0.5 * u) ** 2 - n * dt) /
      (1 - ec * Math.cos(u) + es * Math.sin(u))
    u -= du
    if (Math.abs(du) < 1e-14) break
  }
  const k = 2 * Math.sin(u / 2) ** 2,
    s = Math.sin(u)
  const F = 1 - (a / m.r) * k,
    G = dt - (u - s) / n
  const x = F * f.x + G * f.vx,
    y = F * f.y + G * f.vy,
    z = F * f.z + G * f.vz
  const r = Math.hypot(x, y, z)
  const Fdot = (-n * a * a * s) / (m.r * r),
    Gdot = 1 - (a * k) / r
  f.vx = Fdot * f.x + Gdot * f.vx
  f.vy = Fdot * f.y + Gdot * f.vy
  f.vz = Fdot * f.z + Gdot * f.vz
  f.x = x
  f.y = y
  f.z = z
}

// Stumpff functions for the universal variable. Use series near zero.
function stumpff(z: number) {
  if (z > 1e-6) {
    const s = Math.sqrt(z)
    return { C: (1 - Math.cos(s)) / z, S: (s - Math.sin(s)) / s ** 3 }
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z)
    return { C: (Math.cosh(s) - 1) / -z, S: (Math.sinh(s) - s) / s ** 3 }
  }
  return { C: 1 / 2 - z / 24 + (z * z) / 720, S: 1 / 6 - z / 120 + (z * z) / 5040 }
}

// Universal-variable drift for any conic. Time warp uses it on escape and
// capture paths, where the elliptic form above does not apply. Elapsed time
// grows with the universal anomaly, so Newton steps stay inside a bracket and
// fall back to bisection. Returns false and leaves the flight alone if the
// solve fails to converge.
export function coast(f: OrbitalState, m: Pick<Measurement, 'r' | 'v'>, dt: number) {
  const mu = f.b.mu,
    root = Math.sqrt(mu),
    r0 = m.r,
    alpha = 2 / r0 - (m.v * m.v) / mu,
    dot = f.x * f.vx + f.y * f.vy + f.z * f.vz,
    sigma = dot / root
  const time = (chi: number) => {
    const z = alpha * chi * chi
    const { C, S } = stumpff(z)
    return {
      t: (chi ** 3 * S + sigma * chi * chi * C + r0 * chi * (1 - z * S)) / root,
      r: chi * chi * C + sigma * chi * (1 - z * S) + r0 * (1 - z * C),
    }
  }
  if (dt === 0) return true
  const sign = Math.sign(dt)
  let lo = 0,
    hi = (sign * root * Math.abs(dt)) / r0
  for (let i = 0; i < 200 && sign * (time(hi).t - dt) < 0; i++) {
    lo = hi
    hi *= 2
  }
  if (!Number.isFinite(time(hi).t) || sign * (time(hi).t - dt) < 0) return false
  let chi = 0.5 * (lo + hi),
    converged = false
  for (let i = 0; i < 200; i++) {
    const { t, r } = time(chi)
    if (Math.abs(t - dt) <= 1e-9 * Math.max(1, Math.abs(dt))) {
      converged = true
      break
    }
    if (sign * (t - dt) < 0) lo = chi
    else hi = chi
    const next = chi + ((dt - t) * root) / r
    chi = sign * (next - lo) > 0 && sign * (hi - next) > 0 ? next : 0.5 * (lo + hi)
    if (Math.abs(hi - lo) <= 1e-15 * Math.abs(hi)) {
      converged = Math.abs(time(chi).t - dt) <= 1e-6 * Math.max(1, Math.abs(dt))
      break
    }
  }
  if (!converged || !Number.isFinite(chi)) return false
  const z = alpha * chi * chi
  const { C, S } = stumpff(z)
  const F = 1 - (chi * chi * C) / r0,
    G = dt - (chi ** 3 * S) / root
  const x = F * f.x + G * f.vx,
    y = F * f.y + G * f.vy,
    zz = F * f.z + G * f.vz
  const r1 = Math.hypot(x, y, zz)
  const Fdot = (root / (r1 * r0)) * (z * S - 1) * chi,
    Gdot = 1 - (chi * chi * C) / r1
  f.vx = Fdot * f.x + Gdot * f.vx
  f.vy = Fdot * f.y + Gdot * f.vy
  f.vz = Fdot * f.z + Gdot * f.vz
  f.x = x
  f.y = y
  f.z = zz
  return true
}
