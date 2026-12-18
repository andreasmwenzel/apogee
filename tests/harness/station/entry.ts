import { massProperties } from '../../../src/flight/mass.ts'
import type { ScenarioAction } from '../../../src/cooperative/protocol.ts'
import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import { Spacecraft, type Subassembly } from '../../../src/vehicle/blueprint.ts'
import { required } from '../../../src/required.ts'
import { command } from '../launch/mission.ts'

const stages = [
  ['artemis', 'artemis', 'surge-rcs', 'inline-separator'],
  ['meridian', 'meridian', 'relay-dish', 'tapered'],
  ['argon', 'argon', 'solar-wing', 'tapered'],
  ['firefly', 'firefly', 'science-bay', 'light-separator'],
  ['vela', 'vela', 'antenna', 'light-separator'],
  ['t-6', 'kestrel', 'battery-bank', 'tapered'],
  ['halo', 'halo', 'radiator', 'tapered'],
  ['pulsar', 'pulsar', 'cargo-case', 'inline-separator'],
  ['eclipse', 'eclipse', 'solar-wing', 'tapered'],
  ['t-24', 'peregrine', 'ore-scanner', 'tapered'],
  ['t-80', 'trident', 'radiator', 'tapered'],
  ['t-120', 'tempest', 'surge-rcs', undefined],
] as const

const launchPack: Subassembly = (craft) => {
  craft
    .attach('motors', 'boost-colossus', 'host', { at: 0.5, angle: 0, copies: 4 })
    .attach('joint', 'separator-radial-separator', 'motors')
    .attach('fins', 'fins-delta', 'host', { at: 0.08, angle: Math.PI / 4, copies: 4 })
}

export function entryVehicle() {
  const ship = new Spacecraft()
    .stack('command', 'pod-orion')
    .attach('escape', 'separator-inline-separator', 'command')
  for (const [i, [tank, engine, equipment, joint]] of stages.entries()) {
    ship.install('stage-' + i, (stage) => {
      stage.stack('tank', 'tank-' + tank).attach('equipment', 'utility-' + equipment, 'tank', {
        copies: 2,
        angle: (i * Math.PI) / 4,
        at: 0.55,
      })
      if (!joint) stage.install('launch', launchPack, { host: 'tank' })
      stage.stack('engine', 'engine-' + engine)
      if (joint) stage.attach('joint', 'separator-' + joint, 'engine')
    })
  }
  return { ...ship.build(), paint: 3, fill: 50 }
}

export function entrySequence(room: FlightRoom, owner: Member) {
  const f = required(owner.session.state.f)
  const status: ScenarioAction = {
    label: 'P' + owner.id + ' · Break apart ship',
    progress: 'Staging',
    complete: 'Sequence ended',
    camera: { zoom: 0.82, azimuth: -0.32, tilt: 0.34 },
    framingHeight: massProperties(f).length,
    owner: owner.id,
    remaining: f.stages.length,
    armed: true,
  }
  room.scenario = status
  let due = 0
  return () => {
    if (f.end || f.capsule) {
      status.armed = false
      status.remaining = 0
      return
    }
    if (status.armed || room.tick < due) return
    command(room, owner, 'stage')
    status.remaining = f.capsule ? 0 : f.stages.length
    due = room.tick + 12
  }
}
