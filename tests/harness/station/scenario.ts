import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import { entryVehicle, entrySequence } from './entry.ts'
import { installStation } from './station.ts'
import { impactSequence } from './breakup.ts'
import { Spacecraft, type Subassembly } from '../../../src/vehicle/blueprint.ts'
import { Scenario, type Setup } from '../scenarios/run.ts'
import { formation, descent, circularOrbit } from '../scenarios/placement.ts'

const jets: Subassembly = (craft) => {
  for (const at of [0.25, 0.75])
    craft.attach('jets-' + at, 'utility-surge-rcs', 'tank', { at, angle: 0, copies: 4 })
}

export function escort(i: number) {
  const craft = new Spacecraft()
    .stack('pod', 'pod-scout')
    .stack('tank', i % 2 ? 'tank-eclipse' : 'tank-artemis')
    .stack('motor', !i || i % 2 ? 'engine-eclipse' : 'engine-artemis')
    .install('control', jets, { tank: 'tank' })
  return { ...craft.build(), paint: i % 6 }
}

const offsets = [
  [0, 0, 0],
  [48, 42, -18],
  [54, -40, 17],
  [102, 6, 28],
  [-55, 32, 6],
  [-48, -35, -21],
  [4, 76, 16],
  [10, -78, -8],
] as const

// Circular observer orbits above and below the station. Different radii
// keep the observers apart even as their relative orbital phases change.
const observers = [
  [-330, 320, 260],
  [390, -320, -270],
  [620, 470, -520],
  [-230, -470, 350],
  [10, 620, 140],
  [45, -620, -165],
] as const

export function approach(miss: number, rings = 8): Setup {
  return (run) => {
    run.spawn('player', escort(0), formation(200000, [-170, 20, miss], 18))
    for (const [i, [along, altitude, north]] of observers.entries())
      run.spawn('observer-' + i, escort(i + 1), circularOrbit(200000 + altitude, 300 + along, north))
    const { pilot, flight } = run.spawn('station', escort(7), formation(200000, [300, 0, 0]))
    run.eachTick(installStation(run.room, pilot, flight, rings, 'crash').step)
  }
}

function atmospheric(station: boolean): Setup {
  return (run) => {
    for (const [i, offset] of offsets.slice(0, -1).entries())
      run.spawn('escort-' + i, escort(i), descent(46000, 2100, -380, offset))
    const { pilot, flight } = run.spawn(
      'target',
      station ? escort(7) : entryVehicle(),
      descent(46000, 2100, -380, station ? [300, 0, 0] : [210, 30, -85]),
    )
    run.eachTick(
      station ? installStation(run.room, pilot, flight, 6, 'descent').step : entrySequence(run.room, pilot),
    )
  }
}

function orbital(station: boolean): Setup {
  return (run) => {
    const crew = offsets.map((offset, i) => {
      const core = station && i === offsets.length - 1
      const actor = run.spawn(
        core ? 'station' : 'escort-' + i,
        escort(i),
        formation(200000, core ? [300, 0, 0] : offset),
      )
      if (i && !core) {
        const slide = (value: number) => {
          if (!actor.flight.end) run.send(actor, 'slide', value)
        }
        run.at(60 * i, () => slide(i % 2 ? 1 : -1))
        run.at(60 * i + 240, () => slide(0))
      }
      return actor
    })
    const owner = crew[crew.length - 1]
    run.eachTick(
      station
        ? installStation(run.room, owner.pilot, owner.flight).step
        : impactSequence(
            run.room,
            crew.map((a) => a.flight),
            run.host.id,
          ),
    )
  }
}

export const scenarios = {
  flyby: approach(22),
  crash: approach(0),
  descent: atmospheric(true),
  entry: atmospheric(false),
  station: orbital(true),
  impacts: orbital(false),
}

export function stationRun(room: FlightRoom, pilot: Member, mode: keyof typeof scenarios = 'impacts') {
  return new Scenario(scenarios[mode], room, pilot).afterTick
}
