// Index order is stable for existing v1 blueprints. IDs are used by unlock rules.
export const groups = {
  pod: 'Command',
  tank: 'Tanks',
  engine: 'Engines',
  boost: 'Boosters',
  fins: 'Aero',
  upper: 'Orbital',
  utility: 'Surface',
}
export const defaults = { pod: 0, tank: 1, engine: 1, boost: 1, fins: 1, upper: 0, paint: 0, mounts: [] }
export const paintNames = [
  'Solar orange',
  'Ocean blue',
  'Crimson',
  'Graphite',
  'Mint',
  'Violet',
  'Gold',
  'Polar',
]
export const paints = ['#ff6224', '#198dff', '#e93147', '#29354b', '#0fb894', '#8c67ef', '#ffa916', '#e1eaf6']
const entries = {
  pod: [
    ['Scout', 2900, 1],
    ['Relay', 1200, 1],
    ['Orion', 4700, 1.16],
    ['Pico', 760, 0.72],
    ['Pioneer', 3450, 1.24],
    ['Odyssey', 5450, 1.42],
    ['Quasar', 1820, 0.92],
    ['Nomad', 6150, 1.55],
  ].map(([name, dry, length]) => ({
    name,
    dry,
    length,
    info: dry / 1000 + ' t · ' + ([760, 1200, 1820].includes(dry) ? 'Probe' : 'Crew'),
  })),
  tank: [
    ['T-36', 36, 5.25],
    ['T-64', 64, 6.8],
    ['T-96', 96, 8.45],
    ['T-12', 12, 3.1],
    ['T-24', 24, 4.4],
    ['T-48', 48, 5.9],
    ['T-80', 80, 7.7],
    ['T-120', 120, 9.65],
    ['T-6', 6, 2.4],
    ['T-9', 9, 2.85],
  ].map(([name, m, length]) => ({
    name,
    fuel: m * 1000,
    length,
    dry: m === 6 ? 1800 : m === 9 ? 2300 : Math.round(2400 + m * 61),
    info: m + ' t propellant',
  })),
  engine: [
    ['Swift', 950, 342, 1200, 0.66],
    ['Vector', 1650, 317, 2200, 0.82],
    ['Titan', 2400, 293, 3400, 0.92],
    ['Midge', 550, 359, 820, 0.56],
    ['Peregrine', 1280, 338, 1650, 0.75],
    ['Aurora', 1950, 326, 2480, 0.88],
    ['Trident', 2800, 307, 4100, 0.45, 3],
    ['Atlas', 3150, 298, 5000, 0.48, 3],
    ['Tempest', 3800, 284, 5600, 0.37, 5],
    ['Kite', 300, 185, 800, 0.52],
    ['Kestrel', 420, 250, 820, 0.56],
  ].map(([name, k, isp, dry, r, bells = 1]) => ({
    name,
    force: k * 1000,
    isp,
    dry,
    r,
    bells,
    info: k.toLocaleString('en-US') + ' kN · ' + isp + ' s',
  })),
  boost: [
    ['Bare core', 0, 0, 0, 0, 0],
    ['Twin 18', 18, 900, 4400, 0.606, -0.25],
    ['Heavy 32', 32, 1510, 7700, 0.77, 0.63],
    ['Spark 8', 8, 580, 2350, 0.46, -1.6],
    ['Twin 24', 24, 1220, 5520, 0.67, 0.18],
    ['Heavy 40', 40, 1950, 9600, 0.82, 1],
    ['Colossus', 52, 2400, 11800, 0.89, 1.3],
  ].map(([name, m, k, dry, r, offset]) => ({
    name,
    force: k * 1000,
    fuel: m * 2000,
    isp: 270,
    dry,
    r,
    offset,
    info: k ? '2 × ' + m + ' t · ' + k + ' kN' : 'No boosters',
  })),
  fins: [
    ['Clean', 0, 0, 0],
    ['Swept', 1, 0.84, 2.14],
    ['Delta', 2, 1.54, 3.8],
    ['Canard', 0.65, 0.62, 1.55],
    ['Vector wing', 1.5, 1.32, 2.6],
    ['Strake', 1.25, 0.74, 3.8],
    ['Glider', 2.8, 2.05, 4.2],
  ].map(([name, lift, width, height]) => ({
    name,
    lift,
    width,
    height,
    dry: Math.round(lift * 380),
    info: lift ? lift * 5 + ' m² lift area' : 'No fins',
  })),
  upper: [
    ['Meridian', 13.5, 265, 361, 1600],
    ['Firefly', 6, 125, 385, 840],
    ['Argon', 10, 195, 380, 1200],
    ['Artemis', 17, 325, 355, 1980],
    ['Pulsar', 21, 425, 340, 2540],
    ['Eclipse', 26, 510, 331, 3260],
    ['Halo', 9, 86, 420, 1570],
    ['Wisp', 0.95, 62, 235, 540],
    ['Vela', 2.4, 125, 280, 840],
  ].map(([name, m, k, isp, dry]) => ({
    name,
    fuel: m * 1000,
    force: k * 1000,
    isp,
    dry,
    length: 1.1 + m / 13.5,
    info: m + ' t · ' + k + ' kN',
  })),
  utility: [
    ['Survey camera', 85, 0.05, 'lens'],
    ['Relay dish', 145, 0.25, 'dish'],
    ['Solar wing', 165, 0.38, 'solar'],
    ['Flight recorder', 42, 0.04, 'box'],
    ['Science bay', 320, 0.18, 'bay'],
    ['Rangefinder', 60, 0.06, 'lens'],
    ['Beacon', 25, 0.02, 'lamp'],
    ['Radiator', 220, 0.3, 'grid'],
    ['Antenna', 38, 0.05, 'rod'],
    ['Ore scanner', 420, 0.23, 'dish'],
    ['Battery bank', 185, 0.1, 'box'],
    ['Cargo case', 600, 0.22, 'bay'],
  ].map(([name, dry, area, shape]) => ({ name, dry, area, shape, info: dry + ' kg · ' + area + ' m²' })),
}
// Preserve the blueprint indices while grouping hardware by flight capability.
const levels = {
  pod: [1, 4, 4, 5, 5, 6, 6, 7],
  tank: [4, 4, 5, 2, 3, 5, 6, 7, 1, 1],
  engine: [4, 4, 5, 4, 5, 6, 6, 7, 7, 1, 3],
  boost: [1, 4, 5, 3, 5, 6, 7],
  fins: [1, 1, 4, 2, 5, 6, 7],
  upper: [4, 4, 4, 5, 6, 7, 6, 1, 3],
  utility: [2, 3, 4, 1, 5, 4, 2, 5, 3, 7, 6, 6],
}
export const starter = { ...defaults, tank: 8, engine: 9, boost: 0, upper: 7 }
export const parts = Object.fromEntries(
  Object.entries(entries).map(([slot, list]) => [
    slot,
    list.map((p, index) => ({
      ...p,
      slot,
      index,
      id: slot + '-' + p.name.toLowerCase().replaceAll(' ', '-'),
      tier: levels[slot][index],
    })),
  ]),
)
export const catalogue = {
  ...Object.fromEntries(
    Object.entries(parts)
      .filter(([k]) => k !== 'utility')
      .map(([k, v]) => [k, v.map((p) => p.name)]),
  ),
  paint: paintNames,
}
export const available = (tier = Infinity) =>
  Object.values(parts)
    .flat()
    .filter((p) => p.tier <= tier)
export const requiredSlots = ['pod', 'upper', 'tank', 'engine']
export function emptyDesign() {
  return { pod: null, upper: null, tank: null, engine: null, boost: 0, fins: 0, paint: 0, mounts: [] }
}
export const complete = (c) => !!c && requiredSlots.every((k) => Number.isInteger(c[k]) && parts[k][c[k]])
export function design(input = {}) {
  const c = { ...defaults }
  if ([50, 75].includes(input.fill)) c.fill = input.fill
  if (input.airStart === true) c.airStart = true
  if ([1.5, 2].includes(input.target)) c.target = input.target
  for (const [slot, options] of Object.entries(catalogue)) {
    if (Number.isInteger(input[slot]) && options[input[slot]]) c[slot] = input[slot]
  }
  // Old flight checkpoints omit some slots. Explicit nulls belong to unfinished drafts.
  for (const slot of requiredSlots) if (input[slot] === null) c[slot] = null
  c.mounts = (Array.isArray(input.mounts) ? input.mounts : [])
    .filter(
      (m) =>
        m &&
        Number.isInteger(m.index) &&
        parts.utility[m.index] &&
        Number.isFinite(m.angle) &&
        Number.isFinite(m.at) &&
        m.at >= 0 &&
        m.at <= 1,
    )
    .slice(0, 12)
    .map(({ index, angle, at }) => ({ index, angle, at }))
  return c
}
export function install(config, part, point) {
  if (part.slot === 'utility' && config.tank == null) return
  if (part.slot !== 'utility') return { ...config, [part.slot]: part.index }
  if (!point || config.mounts.length >= 12) return
  const { angle, at } = point
  if (
    config.mounts.some(
      (m) =>
        Math.hypot(2 * Math.sin((m.angle - angle) / 2), (m.at - at) * parts.tank[config.tank].length) < 0.71,
    )
  )
    return
  return { ...config, mounts: [...config.mounts, { index: part.index, angle, at }] }
}
export function build(c) {
  const pod = parts.pod[c.pod],
    tank = parts.tank[c.tank],
    engine = parts.engine[c.engine],
    booster = parts.boost[c.boost],
    fins = parts.fins[c.fins],
    upper = parts.upper[c.upper ?? 0]
  const kit = (c.mounts ?? []).map((m) => parts.utility[m.index])
  const stack = [
    {
      name: 'Core stage',
      dry: tank.dry + engine.dry + fins.dry + kit.reduce((n, p) => n + p.dry, 0),
      fuel: tank.fuel,
      force: engine.force,
      isp: engine.isp,
      radiators: kit.filter((p) => p.id === 'utility-radiator').length,
      extraArea: kit.reduce((n, p) => n + p.area, 0),
    },
    { name: 'Orbital stage', dry: pod.dry + upper.dry, fuel: upper.fuel, force: upper.force, isp: upper.isp },
  ]
  if (c.boost)
    stack.unshift({
      name: 'Boosters',
      airStart: !!c.airStart,
      dry: booster.dry,
      fuel: booster.fuel,
      force: booster.force,
      isp: booster.isp,
    })
  for (const s of stack) s.full = s.fuel
  stack.at(-2).fuel *= (c.fill ?? 100) / 100
  return stack
}
