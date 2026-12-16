// Index order is stable for existing v1 blueprints. IDs are used by unlock rules.
export const groups = {
  pod: 'Command',
  tank: 'Tanks',
  engine: 'Engines',
  boost: 'Boosters',
  fins: 'Aero',
  upper: 'Orbital',
  utility: 'Surface',
  chute: 'Recovery',
  separator: 'Separation',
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
const entries: Catalogue = {
  pod: (
    [
      ['Scout', 'Crew', 2900, 1, 24, 240],
      ['Relay', 'Probe', 1200, 1, 10, 140],
      ['Orion', 'Crew', 4700, 1.16, 30, 320],
      ['Pico', 'Probe', 760, 0.72, 6, 90],
      ['Pioneer', 'Crew', 3450, 1.24, 28, 300],
      ['Odyssey', 'Crew', 5450, 1.42, 36, 400],
      ['Quasar', 'Probe', 1820, 0.92, 16, 200],
      ['Nomad', 'Crew', 6150, 1.55, 42, 480],
    ] as const
  ).map(([name, role, dry, length, torque, battery]) => ({
    probe: role === 'Probe',
    torque: torque * 1000,
    rollTorque: torque * 187.5,
    battery,
    name,
    dry,
    length,
    info: dry / 1000 + ' t · ' + role,
  })),
  tank: (
    [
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
    ] as const
  ).map(([name, m, length]) => ({
    name,
    fuel: m * 1000,
    length,
    dry: m === 6 ? 1800 : m === 9 ? 2300 : Math.round(2400 + m * 61),
    info: m + ' t propellant',
  })),
  engine: (
    [
      ['Swift', 950, 342, 289, 1200, 0.66],
      ['Vector', 1650, 317, 317 * 0.885, 2200, 0.82],
      ['Titan', 2400, 293, 267, 3400, 0.92],
      ['Midge', 550, 359, 280, 820, 0.56],
      ['Peregrine', 1280, 338, 292, 1650, 0.75],
      ['Aurora', 1950, 326, 289, 2480, 0.88],
      ['Trident', 2800, 307, 279, 4100, 0.45, 3],
      ['Atlas', 3150, 298, 273, 5000, 0.48, 3],
      ['Tempest', 3800, 284, 266, 5600, 0.37, 5],
      ['Kite', 300, 185, 185 * 0.885, 800, 0.52],
      ['Kestrel', 420, 250, 221, 820, 0.56],
    ] as const
  ).map(([name, k, isp, seaIsp, dry, r, bells = 1]) => ({
    seaIsp,
    name,
    force: k * 1000,
    isp,
    dry,
    r,
    bells,
    info: k.toLocaleString('en-US') + ' kN · ' + isp + ' s',
  })),
  boost: (
    [
      ['Bare core', 0, 0, 0, 0, 0, 0, 0],
      ['Twin 18', 18, 900, 270, 270 * 0.885, 4400, 0.606, -0.25],
      ['Heavy 32', 32, 1510, 262, 236, 7700, 0.77, 0.63],
      ['Spark 8', 8, 580, 258, 233, 2350, 0.46, -1.6],
      ['Twin 24', 24, 1220, 275, 244, 5520, 0.67, 0.18],
      ['Heavy 40', 40, 1950, 266, 240, 9600, 0.82, 1],
      ['Colossus', 52, 2400, 255, 234, 11800, 0.89, 1.3],
    ] as const
  ).map(([name, m, k, isp, seaIsp, dry, r, offset]) => ({
    name,
    force: k * 1000,
    fuel: m * 2000,
    isp,
    seaIsp,
    dry,
    r,
    offset,
    info: k ? '2 × ' + m + ' t · ' + k + ' kN' : 'No boosters',
  })),
  fins: (
    [
      ['Clean', 0, 0, 0],
      ['Swept', 1, 0.84, 2.14],
      ['Delta', 2, 1.54, 3.8],
      ['Canard', 0.65, 0.62, 1.55],
      ['Vector wing', 1.5, 1.32, 2.6],
      ['Strake', 1.25, 0.74, 3.8],
      ['Glider', 2.8, 2.05, 4.2],
    ] as const
  ).map(([name, lift, width, height]) => ({
    name,
    lift,
    width,
    height,
    dry: Math.round(lift * 380),
    info: lift ? lift * 5 + ' m² lift area' : 'No fins',
  })),
  upper: (
    [
      ['Meridian', 13.5, 265, 361, 288, 1600],
      ['Firefly', 6, 125, 385, 274, 840],
      ['Argon', 10, 195, 380, 281, 1200],
      ['Artemis', 17, 325, 355, 297, 1980],
      ['Pulsar', 21, 425, 340, 286, 2540],
      ['Eclipse', 26, 510, 331, 280, 3260],
      ['Halo', 9, 86, 420, 230, 1570],
      ['Wisp', 0.95, 62, 235, 235 * 0.885, 540],
      ['Vela', 2.4, 125, 280, 245, 840],
    ] as const
  ).map(([name, m, k, isp, seaIsp, dry]) => ({
    seaIsp,
    name,
    fuel: m * 1000,
    force: k * 1000,
    isp,
    dry,
    length: 1.1 + m / 13.5,
    info: m + ' t · ' + k + ' kN',
  })),
  separator: [
    { name: 'Inline separator', dry: 40, info: '40 kg · Stack joint' },
    { name: 'Radial separator', dry: 25, radial: true, info: '25 kg per side' },
    { name: 'Light separator', dry: 15, info: '15 kg · Stack joint' },
  ],
  chute: [
    {
      name: 'Parachute',
      dry: 65,
      area: 1200,
      maxQ: 16000,
      maxHeat: 18000,
      openingLoad: 82000,
      inflation: 0.18,
      info: '65 kg · Main canopy',
    },
    {
      name: 'Drogue',
      dry: 30,
      area: 90,
      maxQ: 50000,
      maxHeat: 40000,
      openingLoad: 62000,
      inflation: 0.34,
      drogue: true,
      info: '30 kg · High-speed braking',
    },
    {
      name: 'Radial parachute',
      dry: 40,
      area: 500,
      maxQ: 20000,
      maxHeat: 18000,
      openingLoad: 41000,
      inflation: 0.22,
      radial: true,
      info: '40 kg each · Pair or quartet',
    },
  ],
  utility: [
    ...(
      [
        ['Survey camera', 85, 0.05, 'lens'],
        ['Relay dish', 145, 0.25, 'dish'],
        ['Solar wing', 165, 0.38, 'solar', { generation: 2, info: '165 kg · 2 EC/s at Terra' }],
        ['Flight recorder', 42, 0.04, 'box'],
        ['Science bay', 320, 0.18, 'bay'],
        ['Rangefinder', 60, 0.06, 'lens'],
        ['Beacon', 25, 0.02, 'lamp'],
        ['Radiator', 220, 0.3, 'grid'],
        ['Antenna', 38, 0.05, 'rod'],
        ['Ore scanner', 420, 0.23, 'dish'],
        ['Battery bank', 185, 0.1, 'box', { battery: 800, info: '185 kg · 800 EC' }],
        ['Cargo case', 600, 0.22, 'bay'],
      ] as const
    ).map(([name, dry, area, shape, equipment]) => ({
      name,
      dry,
      area,
      shape,
      info: dry + ' kg · ' + area + ' m²',
      ...equipment,
    })),
    ...[
      {
        name: 'Puff RCS',
        dry: 28,
        area: 0.08,
        shape: 'rcs' as const,
        force: 500,
        isp: 265,
        seaIsp: 135,
        capacity: 24,
      },
      {
        name: 'Surge RCS',
        dry: 54,
        area: 0.13,
        shape: 'rcs' as const,
        force: 1500,
        isp: 230,
        seaIsp: 160,
        capacity: 60,
      },
    ].map((p) => ({ ...p, info: p.force + ' N · ' + p.isp + ' s · ' + p.capacity + ' kg fuel' })),
    ...(
      [
        ['Axis reaction wheel', 95, 12, 0.27],
        ['Gyro reaction wheel', 260, 36, 0.34],
      ] as const
    ).map(([name, dry, torque, radius]) => ({
      radius,
      name,
      dry,
      area: 0.12,
      shape: 'wheel' as const,
      torque: torque * 1000,
      info: dry + ' kg · ' + torque + ' kN·m',
    })),
  ],
}
// Preserve the blueprint indices while grouping hardware by flight capability.
const levels = {
  pod: [1, 4, 4, 5, 5, 6, 6, 7],
  tank: [4, 4, 5, 2, 3, 5, 6, 7, 1, 1],
  engine: [4, 4, 5, 4, 5, 6, 6, 7, 7, 1, 3],
  boost: [1, 4, 5, 3, 5, 6, 7],
  fins: [1, 1, 4, 2, 5, 6, 7],
  upper: [4, 4, 4, 5, 6, 7, 6, 1, 3],
  chute: [2, 3, 4],
  separator: [2, 3, 4],
  utility: [2, 3, 4, 1, 5, 4, 2, 5, 3, 7, 6, 6, 3, 5, 3, 5],
}
export const starter = { ...defaults, tank: 8, engine: 9, boost: 0, upper: 7 }
// Ground-relative contact speed in m/s, before any suspension travel.
const impactSpeed = {
  pod: 14,
  tank: 6,
  engine: 7,
  upper: 7,
  separator: 9,
  boost: 7,
  fins: 6,
  utility: 5,
  chute: 6,
}
export type Slot = keyof typeof groups
export const isSlot = (slot: unknown): slot is Slot => typeof slot === 'string' && Object.hasOwn(groups, slot)
export type AxialSlot = 'pod' | 'tank' | 'upper' | 'engine'
export type SurfaceSlot = 'boost' | 'tank' | 'fins' | 'utility'
export interface Motor {
  force: number
  isp: number
  seaIsp: number
}
interface Utility {
  area: number
  battery?: number
  generation?: number
  torque?: number
  radius?: number
}
type Equipment = Utility &
  (
    | ({ shape: 'rcs'; capacity: number } & Motor)
    | { shape: 'wheel'; radius: number; torque: number }
    | { shape: 'lens' | 'dish' | 'solar' | 'box' | 'bay' | 'lamp' | 'grid' | 'rod' }
  )
type Specs = {
  pod: { probe: boolean; torque: number; rollTorque: number; battery: number; length: number }
  tank: { fuel: number; length: number }
  upper: Motor & { fuel: number; length: number }
  engine: Motor & { r: number; bells: number }
  boost: Motor & { fuel: number; r: number; offset: number }
  fins: { lift: number; width: number; height: number }
  separator: { radial?: boolean }
  chute: {
    radial?: boolean
    drogue?: boolean
    area: number
    maxQ: number
    maxHeat: number
    openingLoad: number
    inflation: number
  }
  utility: Equipment
}
type Entry = { name: string; dry: number; info: string }
type Catalogue = { [K in Slot]: (Specs[K] & Entry)[] }
export type Part<K extends Slot = Slot> = {
  [S in K]: Specs[S] &
    Entry & {
      slot: S
      index: number
      id: string
      tier: number
      impact: number
    }
}[K]

function category<K extends Slot>(slot: K, list: (Specs[K] & Entry)[]) {
  return list.map((p, index) => ({
    ...p,
    slot,
    index,
    id: slot + '-' + p.name.toLowerCase().replaceAll(' ', '-'),
    tier: levels[slot][index],
    impact: 'probe' in p && p.probe ? 12 : impactSpeed[slot],
  }))
}
export const parts = {
  pod: category('pod', entries.pod),
  tank: category('tank', entries.tank),
  engine: category('engine', entries.engine),
  boost: category('boost', entries.boost),
  fins: category('fins', entries.fins),
  upper: category('upper', entries.upper),
  separator: category('separator', entries.separator),
  chute: category('chute', entries.chute),
  utility: category('utility', entries.utility),
} satisfies { [K in Slot]: Part<K>[] }
const nameOf = (p: Part) => p.name
export const catalogue = {
  pod: parts.pod.map(nameOf),
  tank: parts.tank.map(nameOf),
  engine: parts.engine.map(nameOf),
  boost: parts.boost.map(nameOf),
  fins: parts.fins.map(nameOf),
  upper: parts.upper.map(nameOf),
  paint: paintNames,
}
const inventory: Part[] = Object.values(parts).flat()
export const available = (tier = Infinity) => inventory.filter((p) => p.tier <= tier)
export const partsAtTier = (tier: number) => inventory.filter((p) => p.tier === tier)
export const partById = (id: string) => inventory.find((p) => p.id === id)
