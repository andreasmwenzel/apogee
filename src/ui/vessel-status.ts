import type { VesselMode } from '../fleet/registry.ts'

export const vesselStatus: Record<VesselMode, string> = {
  coast: 'In orbit',
  transit: 'In transit',
  ballistic: 'Coasting',
  surface: 'Landed',
  docked: 'Docked',
  suspended: 'Suspended',
  impact: 'Impact course',
  lost: 'Lost',
  recovered: 'Recovered',
  retired: 'Retired',
}
