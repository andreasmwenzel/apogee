export const groups = {
  pod: 'Command',
  tank: 'Tanks',
  engine: 'Engines',
  boost: 'Boosters',
  fins: 'Aero',
  utility: 'Surface',
  chute: 'Recovery',
  separator: 'Separation',
}
export type Slot = keyof typeof groups
export const isSlot = (slot: unknown): slot is Slot => typeof slot === 'string' && Object.hasOwn(groups, slot)
export type AxialSlot = 'pod' | 'tank' | 'engine'
export type SurfaceSlot = 'separator' | 'boost' | 'tank' | 'fins' | 'utility'
export interface Motor {
  force: number
  isp: number
  seaIsp: number
}
interface Utility {
  cooling?: number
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
interface FuelStorage {
  fuel: number
}
export const diameters = [0.75, 1.5, 2, 3, 4.5, 6] as const
export type Diameter = (typeof diameters)[number]
export type Family = 'Breeze' | 'Stratus' | 'Thunder' | 'Lumen' | 'Zenith'
type Specs = {
  pod: {
    diameter: Diameter
    probe: boolean
    torque: number
    rollTorque: number
    battery: number
    length: number
  }
  tank: FuelStorage & {
    diameter: Diameter
    family: Family
    model: 'classic' | 'insulated' | 'banded' | 'panelled' | 'blanket'
    length: number
  }
  engine: Motor & {
    height: number
    diameter: Diameter
    family: Family
    model: 'starter' | 'sustainer' | 'lift' | 'cluster' | 'vacuum' | 'halo'
    r: number
    bells: number
  }
  boost: Motor & FuelStorage & { r: number; offset: number; height?: number }
  fins: { lift: number; width: number; height: number }
  separator: { radial?: boolean; tapered?: boolean }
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

export interface BasePart {
  id: string
  name: string
  dry: number
  tier: number
  info: string
}
export type Definition<K extends Slot> = BasePart & Specs[K]
export type Part<K extends Slot = Slot> = {
  [S in K]: Definition<S> & { slot: S; index: number; impact: number }
}[K]
