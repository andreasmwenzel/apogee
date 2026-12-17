import type { Definition } from './types.ts'

export const tank: Definition<'tank'>[] = [
  { id: 'tank-t-36', name: 'T-36', tier: 4, dry: 4596, fuel: 36000, length: 5.25 },
  { id: 'tank-t-64', name: 'T-64', tier: 4, dry: 6304, fuel: 64000, length: 6.8 },
  { id: 'tank-t-96', name: 'T-96', tier: 5, dry: 8256, fuel: 96000, length: 8.45 },
  { id: 'tank-t-12', name: 'T-12', tier: 2, dry: 3132, fuel: 12000, length: 3.1 },
  { id: 'tank-t-24', name: 'T-24', tier: 3, dry: 3864, fuel: 24000, length: 4.4 },
  { id: 'tank-t-48', name: 'T-48', tier: 5, dry: 5328, fuel: 48000, length: 5.9 },
  { id: 'tank-t-80', name: 'T-80', tier: 6, dry: 7280, fuel: 80000, length: 7.7 },
  { id: 'tank-t-120', name: 'T-120', tier: 7, dry: 9720, fuel: 120000, length: 9.65 },
  { id: 'tank-t-6', name: 'T-6', tier: 1, dry: 1800, fuel: 6000, length: 2.4 },
  { id: 'tank-t-9', name: 'T-9', tier: 1, dry: 2300, fuel: 9000, length: 2.85 },
].map((p) => ({ ...p, info: p.fuel / 1000 + ' t propellant' }))
