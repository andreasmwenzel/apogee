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
