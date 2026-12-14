import { parallel } from '../vehicle/assembly.js'
import { drift } from './kepler.js'
import { spinOf, wind, relative, surfaceMotion } from './rotation.js'
import { terrainAt } from '../world/surface.js'
import { loads } from './loads.js'
// SI units throughout. Orbital angles increase clockwise from the local zenith.
export const G0 = 9.80665
import { clamp, rad, tau, wrap, position } from './orbital-math.js'
export { clamp, rad, tau, wrap, position }
export const planets = [
  // name, terrain, radius (km), surface g, density at surface, atmospheric height (km),
  // circular orbit radius (km), initial phase, parent, palette
  ['Sol', 'Star', 32000, 20, 0, 0, 0, 0, null, ['#ff872a', '#fffbb1']],
  ['Vesper', 'Volcanic plains', 322, 0.62, 0.05, 20, 2200000, 2.5, 0, ['#562933', '#ff9451']],
  ['Terra', 'Ocean world', 600, 1, 1.225, 48, 4350000, 5.3, 0, ['#184782', '#6dbb95']],
  ['Ares', 'Oxide canyons', 454, 0.58, 0.21, 33, 7320000, 1.3, 0, ['#9a3530', '#ffb16d']],
  ['Zephyr', 'Banded gas giant', 2460, 1.42, 0.54, 110, 15600000, 3.8, 0, ['#824f45', '#ffe3a6']],
  ['Nix', 'Frozen ocean', 726, 0.82, 0.35, 40, 24000000, 0.38, 0, ['#34599f', '#96ebf9']],
  ['Selene', 'Cratered highlands', 149, 0.16, 0, 0, 6100, 1, 2, ['#6d7895', '#edf0ff']],
  ['Ember', 'Basalt calderas', 91, 0.1, 0, 0, 12900, 3.1, 2, ['#803728', '#ff9953']],
  ['Frost', 'Glacial rifts', 209, 0.22, 0, 0, 24200, 5.4, 2, ['#4579b7', '#b9ffff']],
  ['Pico', 'Carbon ridges', 82, 0.09, 0, 0, 5200, 0.6, 3, ['#474353', '#c2a899']],
  ['Saffron', 'Sulfur flats', 251, 0.26, 0.03, 12, 12700, 1.8, 4, ['#9e5720', '#fff293']],
  ['Cirrus', 'Ice shelves', 306, 0.32, 0, 0, 25100, 4.7, 4, ['#427791', '#e1fdff']],
  ['Iolet', 'Crystal basins', 115, 0.12, 0, 0, 48200, 2.9, 4, ['#624898', '#f7d0ee']],
  ['Echo', 'Silicate dunes', 161, 0.17, 0, 0, 7800, 2.7, 5, ['#77695b', '#ffe5cd']],
].map(([name, terrain, r, g, rho, h, d, phase, parent, colors], id) => ({
  id,
  name,
  terrain,
  r,
  g,
  rho,
  h,
  d,
  phase,
  parent,
  colors,
}))
export function system(scale = 1, rotation = false, offset = 0) {
  const bodies = planets.map((p) => {
    const full = scale === 'full'
    const R = full
      ? ([696340, 6052, 6371, 3389, 69911, 24622, 1737][p.id] ?? p.r * 10) * 1000
      : p.r * 1000 * scale
    const gravity = full ? ([274, 8.87, G0, 3.72, 24.79, 11.15, 1.62][p.id] ?? p.g * G0) : p.g * G0 * scale
    return {
      ...p,
      phase: p.phase + (p.parent === 0 ? offset : 0),
      R,
      gravity,
      mu: gravity * R * R,
      H: full ? (p.h ? (p.id === 2 ? 100000 : p.h * 2500) : 0) : p.h * 1000 * scale,
      D: full
        ? ([0, 108200000, 149600000, 227900000, 778500000, 4495100000, 384400, 680000, 970000][p.id] ??
            p.d * 38) * 1000
        : p.d * 1000 * scale,
      full,
      children: [],
    }
  })
  for (const b of bodies.slice(1)) {
    const parent = bodies[b.parent]
    parent.children.push(b)
    b.rate = Math.sqrt(parent.mu / b.D ** 3)
    b.soi = b.D * (b.mu / parent.mu) ** 0.4
  }
  for (const b of bodies) Object.assign(b, spinOf(b, rotation))
  return bodies
}
import { parts, build } from '../vehicle/parts.js'
export { defaults, catalogue, build } from '../vehicle/parts.js'
export function stats(stages) {
  let mass = 0,
    dv = 0
  for (const s of [...stages].reverse()) {
    mass += s.dry + s.fuel
    dv += s.isp * G0 * Math.log(mass / (mass - s.fuel))
  }
  // The core can burn alongside the side boosters. Split the vacuum
  // budget wherever an engine runs dry and discard spent booster mass.
  if (parallel(stages[0]) && !stages[0].airStart) dv = parallelBudget(stages, mass)
  const active = engines(stages)
  return { mass, dv, thrust: active.reduce((n, s) => n + s.force, 0) }
}
function engines(s) {
  return s.slice(0, parallel(s[0]) && !s[0].airStart ? 2 : 1).filter((e) => e.fuel > 0)
}
function parallelBudget(stages, mass, requested = Infinity) {
  const stack = stages.map((s) => ({ ...s }))
  let total = 0
  while (parallel(stack[0]) && stack[0].fuel > 1e-7 && requested > total) {
    const active = engines(stack)
    const flow = active.map((s) => s.force / (G0 * s.isp))
    const rate = flow.reduce((a, b) => a + b)
    const ve = active.reduce((n, s) => n + s.force, 0) / rate
    const dt = Math.min(
      ...active.map((s, i) => s.fuel / flow[i]),
      (mass * (1 - Math.exp((total - requested) / ve))) / rate,
    )
    if (dt < 1e-10) break
    active.forEach((s, i) => (s.fuel = Math.max(0, s.fuel - dt * flow[i])))
    total += ve * Math.log(mass / (mass - rate * dt))
    mass -= rate * dt
  }
  if (Number.isFinite(requested)) {
    stages.forEach((s, i) => (s.fuel = stack[i].fuel))
    return total
  }
  return total + stats(stack.slice(1)).dv
}
export function start(bodies, id, config, auto = true, onFoot = false) {
  const b = bodies[id]
  return {
    b,
    bodies,
    config,
    stages: onFoot ? [] : build(config),
    podMass: onFoot ? 0 : parts.pod[config.pod].dry,
    origin: id,
    temperature: 285,
    peakHeat: 285,
    heatFlux: 0,
    peakG: 0,
    stress: 0,
    load: 0,
    visited: [],
    samples: [],
    t: 0,
    x: 0,
    y: b.R,
    z: 0,
    vz: 0,
    yaw: 0,
    bank: 0,
    vx: -b.wz * b.R,
    vy: 0,
    pitch: 0,
    rate: 0,
    throttle: 1,
    auto,
    q: 0,
    drag: 0,
    gLoad: 0,
    peak: 0,
    topSpeed: 0,
    phase: 'Ascent',
    event: '',
    orbit: false,
  }
}
// x/y span the ecliptic. The launch meridian is +y, local east +x and north -z.
export function measure(f) {
  const { x, y, z = 0, vx, vy, vz = 0, b } = f
  const r = Math.hypot(x, y, z),
    v = Math.hypot(vx, vy, vz),
    alt = r - b.R
  const l = Math.hypot(x, y),
    ex = l ? y / l : 1,
    ey = l ? -x / l : 0
  const ux = x / r,
    uy = y / r,
    uz = z / r,
    nx = -ey * uz,
    ny = ex * uz,
    nz = -l / r
  const vr = ux * vx + uy * vy + uz * vz,
    vt = ex * vx + ey * vy,
    vn = nx * vx + ny * vy + nz * vz
  const horizontal = Math.hypot(vt, vn)
  const p = (r * horizontal) ** 2 / b.mu,
    e = Math.hypot((horizontal ** 2 * r) / b.mu - 1, (horizontal * vr * r) / b.mu)
  const pe = p / (1 + e) - b.R,
    invA = 2 / r - (v * v) / b.mu,
    ap = invA <= 0 ? Infinity : (1 + e) / invA - b.R
  return {
    alt,
    r,
    v,
    vr,
    vt,
    vn,
    horizontal,
    ux,
    uy,
    uz,
    nx,
    ny,
    nz,
    ex,
    ey,
    inclination: Math.acos(clamp((y * vx - x * vy) / (r * horizontal || 1), -1, 1)),
    ap,
    pe,
    p,
    e,
    angle: Math.atan2(x, y),
    circular: Math.sqrt(b.mu / r),
    g: b.mu / r ** 2,
  }
}
export function stage(f) {
  if (f.stages.length < 2) return
  const spent = f.stages.shift()
  if (f.testFlight)
    f.testFlight.separations.push({ t: f.t, name: spent.name, fuel: spent.fuel, full: spent.full })
  f.event = spent.name + ' separated'
}
export const orbitTarget = (body, config) => Math.max(18000, body.H * 1.4) * (config?.target ?? 1)
function pilot(f, m, force, mass, dt) {
  f.yaw = 0
  f.bank = 0
  f.rollRate = f.yawRate = 0
  f.rate = 0
  const target = orbitTarget(f.b, f.config)
  const { alt, vr, vt, circular, pe, ap } = m
  const a = force / mass
  if (pe > Math.max(f.b.H + 500, Math.min(target * 0.86, alt * 0.96)) && (!f.b.soi || ap + f.b.R < f.b.soi)) {
    f.throttle = 0
    f.phase = 'In orbit'
    f.auto = false
    f.align = true
    return
  }
  const turn = (angle) => {
    f.pitch += clamp(wrap(angle - f.pitch), -dt * 0.28, dt * 0.28)
  }
  // Cut the climb burn as soon as the ballistic arc reaches the target.
  const inserting = f.phase === 'Coast to apoapsis' || f.phase === 'Circularizing'
  if ((!inserting || ap < target * 0.9) && ap < target && alt < target * 0.98) {
    const climb = clamp((target - alt) / 42, 0, Math.min(740, 140 + alt * 0.065))
    const up = Math.max(0, m.g - (vt * vt) / m.r + (climb - vr) * 0.18)
    // Limit early acceleration on very light vehicles to avoid cutting
    // off in dense air, where drag can erase most of the coast altitude.
    const limit = Math.min(a, 40)
    const side = Math.sqrt(Math.max(0, limit * limit - up * up)) * clamp((alt - 400) / 6000)
    turn(Math.atan2(side, up))
    f.throttle = Math.min(limit, Math.hypot(side, up)) / a
    f.phase = f.pitch < 0.01 ? 'Liftoff' : 'Gravity turn'
    return
  }
  // During a tangential burn the vertical deceleration falls to zero
  // as orbital speed is reached. Integrate g*(1-(v/vc)^2) over that burn.
  const fraction = clamp(vt / circular)
  const remaining = Math.max(0, circular - vt)
  const fall = (m.g * (1 - fraction) * (2 + fraction)) / 3
  const burnTime = remaining / a
  const coast = vr > fall * burnTime * 1.1 + 3 && (f.phase !== 'Circularizing' || remaining < 0.25)
  if (coast) {
    f.phase = 'Coast to apoapsis'
    const deceleration = m.g * (1 - fraction * fraction)
    f.ignitionIn = (vr - fall * burnTime * 1.1 - 3) / Math.max(0.01, deceleration)
    f.throttle = 0
    turn(Math.PI / 2)
    return
  }
  f.phase = 'Circularizing'
  const up = clamp(((fall * burnTime - vr) / Math.max(1, burnTime)) * 1.5, -0.08 * a, 0.85 * a)
  // A lighter stage may accelerate much faster after separation. Stretch
  // the burn to match the time gravity needs to finish the climb.
  const duration = Math.max(1.25, vr / Math.max(0.01, fall * 1.1))
  const side = Math.min(Math.sqrt(a * a - up * up), remaining / duration)
  // Bound the inward tilt even when the remaining burn is very small.
  const correction = Math.max(up, -0.09 * side)
  turn(Math.atan2(side, correction))
  f.throttle = clamp(Math.hypot(correction, side) / a)
}
function changeBody(f, b, dir) {
  const pos = position(dir === 1 ? f.b : b, f.t)
  for (const k of ['x', 'y', 'vx', 'vy']) f[k] += dir * pos[k]
  f.b = b
  f.auto = false
  f.orbit = false
  f.event = 'Entered ' + b.name + ' space'
}
export function step(f, dt, steer = 0, yaw = 0, roll = 0) {
  if (f.end) return
  const b = f.b,
    m = measure(f)
  while (f.auto && f.stages[0].fuel <= 0 && f.stages.length > 1) stage(f)
  const firing = engines(f.stages)
  const mass = f.stages.reduce((n, s) => n + s.fuel + s.dry, 0)
  const rho =
    b.H > 0 && m.alt < b.H
      ? b.rho *
        Math.exp(-Math.max(0, m.alt) / (b.full && b.id === 2 ? 8400 : b.H / 8)) *
        (1 - clamp((m.alt / b.H) * 10 - 9))
      : 0
  const efficiency = 1 - (0.115 * rho) / 1.225
  const force = firing.reduce((n, s) => n + s.force * efficiency, 0)
  const flow = relative(f)
  const q = 0.5 * rho * flow.v * flow.v
  const hv = surfaceMotion(f, m)
  const alpha = wrap(f.pitch - Math.atan2(hv.vt * Math.cos(f.yaw) + hv.vn * Math.sin(f.yaw), m.vr))
  const lateral = parallel(f.stages[0])
  const core = f.stages[lateral ? 1 : 0] ?? {}
  const fins = core.lift ?? (f.stages.length > 1 ? parts.fins[f.config.fins].lift : 0)
  if (f.auto && force) pilot(f, m, force, mass, dt)
  else {
    f.auto = false
    // Fin restoring moment and gimbal torque act about the instantaneous
    // transverse inertia of a slender stack. SAS damps angular velocity.
    const length = core.length ? 22 + core.length * 2.9 : 10
    const inertia = (mass * length ** 2) / 12
    const moment = force * f.throttle * length * 0.046 + mass * 38
    const restoring = Math.sin(alpha) * q * fins * length * 1.6
    f.rate += ((steer * moment) / inertia - f.rate * 2.3 - restoring / inertia) * dt
    // Integrate heading and roll in simulation time, including damping
    // after a key is released. Use an exponential response at high warp.
    const response = 1 - Math.exp(-4 * dt)
    const authority = clamp(moment / inertia, 0.5, 5)
    f.yawRate = (f.yawRate ?? 0) * (1 - response) + response * yaw * authority * 0.4
    f.rollRate = (f.rollRate ?? 0) * (1 - response) + response * roll * 2
    if (!f.align && !f.hold && !f.guidance) f.yaw = wrap(f.yaw + f.yawRate * dt)
    f.bank = wrap(f.bank + f.rollRate * dt)
    if (steer || f.throttle) f.align = false
    if (f.hold || f.align) {
      const vector = m.alt < b.H || f.gear ? hv : m
      const velocity = Math.atan2(vector.horizontal, m.vr)
      if (vector.horizontal > 0.0001 && !['up', 'down'].includes(f.hold))
        f.yaw = wrap(f.yaw + clamp(wrap(Math.atan2(vector.vn, vector.vt) - f.yaw), -1.8 * dt, 1.8 * dt))
      const target =
        f.hold === 'up' ? 0 : f.hold === 'down' ? Math.PI : velocity + (f.hold === 'retrograde' ? Math.PI : 0)
      const error = wrap(target - f.pitch)
      f.rate = 0
      f.pitch += clamp(error * Math.min(1, dt * 4), -1.8 * dt, 1.8 * dt)
    }
    f.pitch = wrap(f.pitch + f.rate * dt)
    if (f.chute) f.pitch *= Math.exp(-3 * dt)
    f.phase = f.orbit
      ? 'In orbit'
      : m.vr < 0
        ? 'Descent'
        : f.throttle && force
          ? 'Powered flight'
          : 'Coasting'
  }
  let thrust = 0
  for (const s of firing) {
    const burn = Math.min(s.fuel, (s.force * f.throttle * dt) / (G0 * s.isp))
    s.fuel -= burn
    thrust += (burn * G0 * s.isp * efficiency) / dt
  }
  // Transonic wave drag, cross-flow drag and lifting surfaces.
  const mach = flow.v / 336
  const area = 10 + (lateral ? 4 * (f.stages[0].copies ?? 2) : 0) + (core.extraArea || 0)
  const up = Math.cos(f.pitch),
    east = Math.sin(f.pitch) * Math.cos(f.yaw),
    north = Math.sin(f.pitch) * Math.sin(f.yaw)
  const tx = up * m.ux + east * m.ex + north * m.nx,
    ty = up * m.uy + east * m.ey + north * m.ny,
    tz = up * m.uz + north * m.nz
  const dx = flow.x / (flow.v || 1),
    dy = flow.y / (flow.v || 1),
    dz = flow.z / (flow.v || 1)
  const dot = clamp(tx * dx + ty * dy + tz * dz, -1, 1)
  const cd =
    0.23 + 0.27 * Math.exp(-(((mach - 1.05) / 0.31) ** 2)) + 0.11 * clamp(mach - 1) + 1.15 * (1 - dot * dot)
  if (f.chute) f.chute = clamp(f.chute + dt * (flow.v > 45 ? 0.015 : 0.17))
  const canopy = f.chute ? f.chute ** 2 * f.podMass * 0.4 : 0
  const drag = q * (f.capsule ? 6.2 + canopy : (area + fins * 0.65) * cd)
  // Project the vehicle axis onto the plane perpendicular to the airflow.
  const lift = f.capsule ? 0 : q * (1.8 + fins * 5) * 2 * dot,
    bank = Math.cos(f.bank),
    cross = Math.sin(f.bank)
  const ax = (thrust * tx - drag * dx + lift * ((tx - dot * dx) * bank + (dy * tz - dz * ty) * cross)) / mass
  const ay = (thrust * ty - drag * dy + lift * ((ty - dot * dy) * bank + (dz * tx - dx * tz) * cross)) / mass
  const az = (thrust * tz - drag * dz + lift * ((tz - dot * dz) * bank + (dx * ty - dy * tx) * cross)) / mass
  // Switch to exact two-body drift only when no force, terrain or sphere
  // crossing can invalidate the conic. Keep the usual attitude/thermal tick.
  if (
    !thrust &&
    !rho &&
    m.pe > Math.max(b.H, 350) &&
    Number.isFinite(m.ap) &&
    (!b.soi || m.ap + b.R < b.soi) &&
    b.children.every((child) => m.ap + b.R < child.D - child.soi)
  ) {
    drift(f, m, dt)
  } else {
    f.vx += ((ax - m.g * m.ux) * dt) / 2
    f.vy += ((ay - m.g * m.uy) * dt) / 2
    f.vz += ((az - m.g * m.uz) * dt) / 2
    f.x += f.vx * dt
    f.y += f.vy * dt
    f.z += f.vz * dt
    const k = b.mu / Math.hypot(f.x, f.y, f.z) ** 3
    f.vx += ((ax - k * f.x) * dt) / 2
    f.vy += ((ay - k * f.y) * dt) / 2
    f.vz += ((az - k * f.z) * dt) / 2
  }
  f.t += dt
  f.q = q
  f.drag = drag
  f.gLoad = Math.hypot(ax, ay, az) / G0
  f.thrust = thrust
  const n = measure(f)
  f.peak = Math.max(f.peak, n.alt)
  f.topSpeed = Math.max(f.topSpeed, n.v)
  loads(f, rho, flow.v, dt)
  if (f.end) return
  const ground = terrainAt(b, n, f.t)
  if (
    n.alt <= ground &&
    n.vr < 0 &&
    relative(f).v < 8 &&
    ((f.gear && Math.cos(f.pitch) > 0.94) || f.chute) &&
    ![0, 4].includes(b.id)
  ) {
    f.touchdown = { speed: relative(f).v, vertical: n.vr, body: b.id, t: f.t }
    Object.assign(f, {
      x: n.ux * (b.R + ground),
      y: n.uy * (b.R + ground),
      z: n.uz * (b.R + ground),
      vx: 0,
      vy: 0,
      vz: 0,
      landed: true,
      throttle: 0,
      thrust: 0,
      auto: false,
      align: false,
      hold: null,
      pitch: 0,
      rate: 0,
      phase: 'Landed',
      orbit: false,
    })
    const surfaceV = wind(f)
    f.vx = surfaceV.x
    f.vy = surfaceV.y
    f.vz = surfaceV.z
    if (!f.visited.includes(b.id)) f.visited.push(b.id)
    f.event = 'Touchdown on ' + b.name
    return
  }
  if (n.alt < ground - 0.01) {
    f.end =
      b.id === 0 || b.id === 4
        ? 'Lost in atmosphere'
        : f.gear
          ? 'Landing gear failure'
          : relative(f).v < 8
            ? 'Soft landing'
            : 'Impact'
    f.throttle = 0
    return
  }
  if (stableOrbit(b, n)) {
    if (!f.orbit) f.event = 'Orbit achieved around ' + b.name
    f.orbit = true
    f.achieved = true
  } else f.orbit = false
  if (b.soi && n.r > b.soi) changeBody(f, f.bodies[b.parent], 1)
  else
    for (const child of b.children) {
      const pos = position(child, f.t)
      if (Math.hypot(f.x - pos.x, f.y - pos.y, f.z) < child.soi) {
        changeBody(f, child, -1)
        break
      }
    }
}

export function stableOrbit(b, m) {
  return m.pe > b.H && Number.isFinite(m.ap) && (!b.soi || m.ap < b.soi - b.R)
}

// Guided transfers use instantaneous burns. Between burns the regular physics
// integrator flies the ship, including encounters with other moons.
export function planTransfer(f, target) {
  const m = measure(f)
  if (
    !f.orbit ||
    f.auto ||
    f.docked ||
    f.guidance ||
    f.transfer ||
    f.node ||
    target.parent !== f.b.id ||
    !target.parent ||
    m.vt < 0 ||
    m.inclination > 0.002 ||
    m.ap + f.b.R > target.D * 0.5
  )
    return
  const semimajor = (m.r + target.D) / 2
  const duration = Math.PI * Math.sqrt(semimajor ** 3 / f.b.mu)
  const v = Math.sqrt(f.b.mu * (2 / m.r - 1 / semimajor))
  const phase = wrap(m.angle + Math.PI - target.phase - target.rate * (f.t + duration))
  const dv = Math.hypot(m.vr, v - m.vt, m.vn)
  const capture = target.rate * target.D - (v * m.r) / target.D + Math.sqrt(target.mu / (1.3 * target.R))
  return { v, duration, phase, dv, capture }
}
export function spendDeltaV(f, dv) {
  if (!(dv > 0 && stats(f.stages).dv >= dv)) return false
  if (parallel(f.stages[0]) && !f.stages[0].airStart) {
    dv -= parallelBudget(f.stages, stats(f.stages).mass, dv)
    if (dv > 1e-6) stage(f)
  }
  while (dv > 1e-6) {
    const e = f.stages[0],
      mass = stats(f.stages).mass,
      ve = G0 * e.isp
    const used = Math.min(e.fuel, mass * (1 - Math.exp(-dv / ve)))
    dv -= ve * Math.log(mass / (mass - used))
    e.fuel -= used
    if (dv > 1e-6) stage(f)
  }
  return true
}
function impulse(f, m, vt) {
  const dv = Math.hypot(m.vr, vt - m.vt, m.vn)
  if (dv && !spendDeltaV(f, dv)) return false
  f.vx = vt * m.ex
  f.vy = vt * m.ey
  f.vz = 0
  f.align = true
  return true
}
export function transferStep(f, dt) {
  const x = f.transfer,
    target = x.target
  const abort = (reason) => {
    f.transfer = null
    f.event = reason
  }
  if (x.leg === 'Wait') {
    // Search for the next departure with the moon at the opposite apsis on arrival.
    const plan = planTransfer({ ...f, transfer: null }, target)
    if (!plan) return abort('Departure orbit lost')
    if (Math.abs(plan.phase) < 0.002) {
      if (!impulse(f, measure(f), plan.v)) return abort('Insufficient fuel for transfer')
      x.leg = 'Cruise'
      x.eta = f.t + plan.duration
      f.event = 'Departure burn complete'
    }
  }
  step(f, dt)
  if (!f.transfer) return
  if (x.leg === 'Cruise') {
    if (f.b === target) {
      const m = measure(f),
        a = (m.r + target.R * 1.3) / 2
      if (!impulse(f, m, Math.sqrt(target.mu * (2 / m.r - 1 / a))))
        return abort('Insufficient fuel for capture')
      x.leg = 'Capture'
      x.eta = f.t + Math.PI * Math.sqrt(a ** 3 / target.mu)
      f.event = target.name + ' capture burn'
    } else if (f.b.id !== target.parent || f.t > x.eta + 100) return abort('Trajectory missed ' + target.name)
  }
  if (x.leg === 'Capture' && f.t >= x.eta) {
    const m = measure(f)
    if (!impulse(f, m, m.circular)) return abort('Insufficient fuel to circularize')
    f.transfer = null
    f.event = 'Arrival · ' + target.name + ' orbit'
  }
}
