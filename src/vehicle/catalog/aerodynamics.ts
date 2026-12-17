import type { Definition } from './types.ts'

export const fins: Definition<'fins'>[] = [
  { id: 'fins-clean', name: 'Clean', tier: 1, dry: 0, lift: 0, width: 0, height: 0 },
  { id: 'fins-swept', name: 'Swept', tier: 1, dry: 380, lift: 1, width: 0.84, height: 2.14 },
  { id: 'fins-delta', name: 'Delta', tier: 4, dry: 760, lift: 2, width: 1.54, height: 3.8 },
  { id: 'fins-canard', name: 'Canard', tier: 2, dry: 247, lift: 0.65, width: 0.62, height: 1.55 },
  { id: 'fins-vector-wing', name: 'Vector wing', tier: 5, dry: 570, lift: 1.5, width: 1.32, height: 2.6 },
  { id: 'fins-strake', name: 'Strake', tier: 6, dry: 475, lift: 1.25, width: 0.74, height: 3.8 },
  { id: 'fins-glider', name: 'Glider', tier: 7, dry: 1064, lift: 2.8, width: 2.05, height: 4.2 },
].map((p) => ({ ...p, info: p.lift ? p.lift * 5 + ' m² lift area' : 'No fins' }))
