import { Color } from 'three'
import { defaultPaint, paints, type Primary } from '../vehicle/catalog.ts'

export type Paint = Readonly<{ primary: string; dark: string; illuminated: string }>

// Mix in linear light so the same finishes work in textures, vertex colors and Canvas.
function finishes(primary: string): Paint {
  const tint = (towards: string, amount: number) =>
    '#' + new Color(primary).lerp(new Color(towards), amount).getHexString()
  return Object.freeze({
    primary,
    dark: tint('#192637', 0.7),
    illuminated: tint('#ffffff', 0.19),
  })
}

export const metal = {
  steel: '#576780',
  structuralSteel: '#424f65',
  silver: '#8694a7',
  copper: '#ec984f',
  titanium: '#7d8fa1',
} as const

export const panel = { ivory: '#f3f4ef', graphite: '#172238' } as const
export const safety = { stripe: '#ffbd40', beacon: '#ff8943' } as const

// Only immutable paint is shared. Each builder owns its meshes and materials.
function modelFactory(primary: string) {
  const paint = finishes(primary)
  return Object.freeze({
    paint,
    create<Args extends unknown[], Result>(build: (paint: Paint, ...args: Args) => Result, ...args: Args) {
      return build(paint, ...args)
    },
  })
}

export type Models = ReturnType<typeof modelFactory>
const swatches = paints.map(modelFactory)

export function systemModels(color: Primary | null | undefined) {
  return swatches[defaultPaint(color)]
}

export function vehicleModels(design: { paint: number }) {
  return swatches[design.paint]
}
