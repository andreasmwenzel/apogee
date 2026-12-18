import { Spacecraft, writeBlueprint, type Subassembly } from '../src/vehicle/blueprint.ts'

export const recovery: Subassembly = (craft) => {
  craft.attach('chute', 'chute-parachute', 'pod').attach('escape', 'separator-inline-separator', 'pod')
}

export function boosters(copies: 2 | 4): Subassembly {
  return (craft) => {
    craft
      .attach('clamps', 'separator-radial-separator', 'host', { at: 0.5, angle: Math.PI / 2, copies })
      .attach('motors', 'boost-twin-18', 'clamps')
  }
}

export function fourBoosters() {
  return new Spacecraft()
    .stack('command', 'pod-scout')
    .install('recovery', recovery, { pod: 'command' })
    .stack('core', 'tank-t-64')
    .stack('motor', 'engine-vector')
    .install('radial', boosters(4), { host: 'core' })
    .build()
}

if (import.meta.main) console.log(writeBlueprint('Quartet', fourBoosters()))
