import type { Flight, Measurement } from './sim.ts'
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
// capture paths, where the elliptic form above does not apply.
export function coast(f: Flight, m: Pick<Measurement, 'r' | 'v'>, dt: number) {
  const mu = f.b.mu,
    root = Math.sqrt(mu),
    r0 = m.r,
    alpha = 2 / r0 - (m.v * m.v) / mu,
    dot = f.x * f.vx + f.y * f.vy + f.z * f.vz,
    sigma = dot / root
  let chi
  if (alpha > 1e-12) chi = root * alpha * dt
  else if (alpha < -1e-12) {
    const a = 1 / alpha,
      sign = Math.sign(dt)
    chi =
      sign *
      Math.sqrt(-a) *
      Math.log(
        Math.max(
          1e-12,
          (-2 * mu * alpha * Math.abs(dt)) / (dot + sign * Math.sqrt(-mu * a) * (1 - r0 * alpha)),
        ),
      )
    if (!Number.isFinite(chi)) chi = (root * dt) / r0
  } else chi = (root * dt) / r0
  let C = 0.5,
    S = 1 / 6,
    r = r0
  for (let i = 0; i < 60; i++) {
    const z = alpha * chi * chi
    ;({ C, S } = stumpff(z))
    r = chi * chi * C + sigma * chi * (1 - z * S) + r0 * (1 - z * C)
    const t = (chi ** 3 * S + sigma * chi * chi * C + r0 * chi * (1 - z * S)) / root
    const step = ((dt - t) * root) / r
    chi += step
    if (Math.abs(step) < 1e-12 * Math.max(1, Math.abs(chi))) break
  }
  const z = alpha * chi * chi
  ;({ C, S } = stumpff(z))
  const F = 1 - (chi * chi * C) / r0,
    G = dt - (chi ** 3 * S) / root
  const x = F * f.x + G * f.vx,
    y = F * f.y + G * f.vy,
    zz = F * f.z + G * f.vz
  r = Math.hypot(x, y, zz)
  const Fdot = (root / (r * r0)) * (z * S - 1) * chi,
    Gdot = 1 - (chi * chi * C) / r
  f.vx = Fdot * f.x + Gdot * f.vx
  f.vy = Fdot * f.y + Gdot * f.vy
  f.vz = Fdot * f.z + Gdot * f.vz
  f.x = x
  f.y = y
  f.z = zz
}
