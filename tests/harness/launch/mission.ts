import { FlightRoom, type Member } from '../../../src/cooperative/room.ts'
import { measure, type FlightExperiment } from '../../../src/flight/sim.ts'
import { design } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'
import type { Update } from '../../../src/cooperative/protocol.ts'

export const switches = ['noAirForces', 'noFinResponse', 'noEntryHeat', 'noExternalHeat'] as const
export type Switch = (typeof switches)[number]
export type LabUpdate = Update & { run: number; options: FlightExperiment; pauseAt?: number }

export function command(room: FlightRoom, m: Member, type: string, value?: unknown) {
  room.input(m, { seq: m.ack + 1, command: { type, value } })
}
export function launch(room: FlightRoom, m: Member, orbit = false) {
  command(room, m, 'launch', { site: 2, config: design() })
  const f = required(m.session.state.f),
    id = m.id
  if (orbit) {
    Object.assign(f, {
      x: 0,
      y: f.b.R + 200000,
      z: 0,
      vy: 0,
      vz: 0,
      throttle: 0,
      orbit: true,
      phase: 'In orbit',
    })
    f.vx = measure(f).circular
    // Offset circular orbits along-track.
    const a = (id * 500) / f.y
    f.x = f.y * Math.sin(a)
    f.y *= Math.cos(a)
    f.vy = -f.vx * Math.sin(a)
    f.vx *= Math.cos(a)

    f.thrust = 0
  }
  return f
}
export function restart(room: FlightRoom, orbit: boolean, disabled: Switch[]) {
  room.tick = 0
  room.experiment = Object.fromEntries(disabled.map((key) => [key, true]))
  for (const m of room.members.values()) {
    command(room, m, 'retire')
    delete m.pauseAt
    launch(room, m, orbit)
  }
  room.debris.detached.length = 0
}
export function pilot(id: number, orbit = false) {
  const room = new FlightRoom()
  for (let i = 1; i < id; i++) room.join()
  const m = room.join()
  return { id, f: launch(room, m, orbit), vessel: m.vessel }
}
