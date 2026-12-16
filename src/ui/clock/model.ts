import type { Flight } from '../../flight/sim.ts'
export const frozen = (f: Flight) => !!(f.landed || f.docked)
