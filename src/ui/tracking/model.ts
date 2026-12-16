import { type Vessel as Ship } from '../../fleet/registry.ts'
export const serial = (entry: Ship) => String(entry.number).padStart(2, '0')
