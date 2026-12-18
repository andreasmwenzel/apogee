import type { Part } from '../vehicle/parts.ts'
import { metal, panel } from './palette.ts'

export type EngineModel = Part<'engine'>['model']
export type TankModel = Part<'tank'>['model']

// The exit stays at the catalogue radius. The throat and flare define the silhouette.
export const bells = {
  starter: { throat: 0.31, curve: 0.07, bands: [6], jacket: '#a45933', feeds: 4 },
  sustainer: { throat: 0.285, curve: 0.71, bands: [2, 5, 8], jacket: metal.steel, feeds: 8 },
  lift: { throat: 0.37, curve: 0.89, bands: [2, 3, 4, 7, 8], jacket: '#353c49', feeds: 12 },
  cluster: { throat: 0.32, curve: 0.45, bands: [3, 7], jacket: metal.titanium, feeds: 6 },
  vacuum: { throat: 0.22, curve: 0.18, bands: [2, 8], jacket: panel.graphite, feeds: 6 },
  halo: { throat: 0.19, curve: 0.54, bands: [1, 9], jacket: '#afbacb', feeds: 4 },
} satisfies Record<
  EngineModel,
  { throat: number; curve: number; bands: number[]; jacket: string; feeds: number }
>

export function bellWidth(model: EngineModel, t: number) {
  const { throat, curve } = bells[model]
  return 0.953 - (0.953 - throat) * t * (1 - curve + curve * t)
}

export const tanks = {
  classic: { shell: panel.ivory, ribs: 0, hoops: [] },
  banded: { shell: panel.ivory, ribs: 0, hoops: [0.19, 0.81] },
  insulated: { shell: '#bd6236', ribs: 0, hoops: [0.07, 0.93] },
  panelled: { shell: metal.structuralSteel, ribs: 12, hoops: [0.5] },
  blanket: { shell: '#d39a48', ribs: 8, hoops: [0.23, 0.77] },
} satisfies Record<TankModel, { shell: string; ribs: number; hoops: number[] }>
