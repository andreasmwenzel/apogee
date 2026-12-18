import { design, starter } from '../../src/vehicle/parts.ts'

export function careerDesign(level: 1 | 2 | 3) {
  if (level === 1) return design(starter)
  if (level === 2) return design({ ...starter, tank: 3 })
  return design({ ...starter, tank: 4, engine: 10, upper: { tank: 18, engine: 19 }, boost: 3 })
}
