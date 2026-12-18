import { FlightRoom } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { required } from '../../../src/required.ts'
import { crossing } from './crossing.ts'
import { launch } from './mission.ts'

const source = crossing()
for (let i = 0; i < 180; i++) source.step()
const engine = required(source.b.released)[0]

export function fixture() {
  const room = new FlightRoom()
  const rep = new Replication(room)
  const members = Array.from({ length: 8 }, () => room.join())
  const ships = members.map((m) => launch(room, m, true))
  function inject(count: number, mode = 'orbit') {
    for (let i = 0; i < count; i++) {
      const f = ships[i % ships.length]
      const j = Math.floor(i / ships.length)
      const near = mode === 'cloud'
      const anchor = near ? ships[(i + 1) % ships.length] : f
      f.released ??= []
      f.released.push({
        ...structuredClone(engine),
        x: anchor.x + (near ? 8 + (j % 8) : 0),
        y: anchor.y + (near ? Math.floor(j / 8) : 0),
        z: near ? 0 : 150 + j * 12,
        vx: anchor.vx,
        vy: anchor.vy,
        vz: 0,
        age: mode === 'expiry' ? (120 * i) / count : 0,
      })
    }
  }
  function replace() {
    room.leave(members[7].id)
    members[7] = room.join()
    ships[7] = launch(room, members[7], true)
  }
  return { room, rep, members, ships, inject, replace }
}
