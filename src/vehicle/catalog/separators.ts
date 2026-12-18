import type { Definition } from './types.ts'

export const separator: Definition<'separator'>[] = [
  {
    id: 'separator-inline-separator',
    name: 'Inline separator',
    tier: 2,
    dry: 40,
    info: '40 kg \u00b7 Stack joint',
  },
  {
    id: 'separator-radial-separator',
    name: 'Radial separator',
    tier: 3,
    dry: 25,
    radial: true,
    info: '25 kg per side',
  },
  {
    id: 'separator-light-separator',
    name: 'Light separator',
    tier: 4,
    dry: 15,
    info: '15 kg \u00b7 Stack joint',
  },
  {
    id: 'separator-tapered',
    name: 'Tapered separator',
    tier: 2,
    dry: 120,
    tapered: true,
    info: '120 kg · Adapts stack widths',
  },
]
