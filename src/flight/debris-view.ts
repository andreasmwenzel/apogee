import type { Design } from '../vehicle/parts.ts'
import type { Released } from './separation.ts'
import type { Flight } from './sim.ts'

// A display layer, outside the predicted pilot checkpoint. One scene has
// one copy of the field even while its original pilot is between flights.
export const views = new WeakMap<Flight, Released[]>()
export const sources = new WeakMap<
  Released,
  { id: number | string; design: Partial<Design> & Pick<Design, 'paint'> }
>()
export const visibleDebris = (f: Flight) => views.get(f) ?? f.released
export const debrisSource = (piece: Released) => sources.get(piece)
