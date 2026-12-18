import { required } from '../src/required.ts'
import { type Design, type Part, emptyDesign, install, parts } from '../src/vehicle/parts.ts'
import { place } from '../src/vehicle/assembly.ts'

export const fit = (...args: Parameters<typeof install>) =>
  required(install(...args), 'Part installation failed')
export const mount = (...args: Parameters<typeof place>) => required(place(...args), 'Part placement failed')

export function testCore() {
  return [parts.pod[0], parts.tank[8], parts.engine[9]].reduce((c, p) => fit(c, p), emptyDesign())
}

export function insertStage(c: Design, tank: Part<'tank'>, engine: Part<'engine'>) {
  return mount(mount(c, tank, { insert: 1 }), engine, { insert: 2 })
}
