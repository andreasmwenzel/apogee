import { massProperties } from '../../../src/flight/mass.ts'
import type { StationStatus } from '../../../src/cooperative/protocol.ts'
import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import { compose } from '../../../src/vehicle/assembly.ts'
import { emptyDesign, type StackNode } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'
import { command } from '../launch/mission.ts'

// Use the same explicit stack, separators and surface mounts as the workshop.
// The normal launch command validates and compiles it, including propellant.
export function entryVehicle() {
  const nodes: StackNode[] = [{ slot: 'pod', index: 2, separator: 0, sides: [] }]
  // Tank, engine, paired utility and separator below the engine.
  const stages = [
    [13, 14, 13, 0],
    [10, 11, 1, 3],
    [12, 13, 2, 3],
    [11, 12, 4, 2],
    [18, 19, 8, 2],
    [8, 10, 10, 3],
    [16, 17, 7, 3],
    [14, 15, 11, 0],
    [15, 16, 2, 3],
    [4, 4, 9, 3],
    [6, 6, 7, 3],
    [7, 8, 13, undefined],
  ] as const
  for (const [i, [tank, engine, utility, separator]] of stages.entries()) {
    const last = i === stages.length - 1
    const node: StackNode = {
      slot: 'tank',
      index: tank,
      sides: [{ slot: 'utility', index: utility, copies: 2, angle: (i * Math.PI) / 4, at: 0.55 }],
    }
    if (last) {
      node.sides.push({ slot: 'boost', index: 6, copies: 4, angle: 0, at: 0.5, separator: 1 })
      node.sides.push({ slot: 'fins', index: 2, copies: 4, angle: Math.PI / 4, at: 0.08 })
    }
    nodes.push(node, {
      slot: 'engine',
      index: engine,
      sides: [],
      ...(separator != null && { separator }),
    })
  }
  return compose({ ...emptyDesign(), paint: 3, fill: 50 }, nodes)
}

export function entrySequence(room: FlightRoom, owner: Member) {
  const f = required(owner.session.state.f)
  const status: StationStatus = {
    kind: 'entry',
    framingHeight: massProperties(f).length,
    owner: owner.id,
    remaining: f.stages.length,
    armed: true,
  }
  room.station = status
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
