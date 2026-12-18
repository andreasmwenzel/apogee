import { Spacecraft, writeBlueprint } from '../src/vehicle/blueprint.ts'

export function fourBoosters() {
  return new Spacecraft()
    .stack('command', 'pod-scout')
    .attach('recovery', 'chute-parachute', 'command')
    .attach('escape', 'separator-inline-separator', 'command')
    .stack('core', 'tank-t-64')
    .stack('motor', 'engine-vector')
    .attach('clamps', 'separator-radial-separator', 'core', { at: 0.5, angle: Math.PI / 2, copies: 4 })
    .attach('motors', 'boost-twin-18', 'clamps')
    .build()
}

if (import.meta.main) console.log(writeBlueprint('Quartet', fourBoosters()))
