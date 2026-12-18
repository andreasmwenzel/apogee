import { FlightRoom } from '../../../src/cooperative/room.ts'
import { measure } from '../../../src/flight/sim.ts'
import { rotate } from '../../../src/flight/rotation.ts'
import { design } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'
import { command } from './mission.ts'

// An early jettison on a parallel burn. The other ship coasts across
// the right-hand motor's path in the same orbital plane.
export function crossing(x = 21, y = 53, swap = false) {
  const room = new FlightRoom()
  const pair = [room.join(), room.join()]
  const [carrier, target] = swap ? pair.reverse() : pair
  const [a, b] = [carrier, target].map((p, i) => {
    const config = design({ upper: null, boost: i ? 0 : 1, fins: 0, paint: i ? 5 : 0 })
    command(room, p, 'launch', { site: 2, config })
    const f = required(p.session.state.f)
    Object.assign(f, {
      x: i ? x : 0,
      y: f.b.R + 200000 + (i ? y : 0),
      z: 0,
      vy: i ? 17 : 0,
      vz: 0,
      pitch: i ? Math.PI / 2 : 0,
      throttle: i ? 0 : 1,
      thrust: 0,
      orbit: true,
      phase: 'In orbit',
    })
    if (i) f.stages[0].fuel *= 0.1
    f.vx = measure(f).circular
    const v = rotate(f.b, { x: f.vx, y: f.vy, z: 0 }, 7200)
    Object.assign(f, rotate(f.b, f, 7200), { vx: v.x, vy: v.y })
    return f
  })
  function step() {
    if (room.tick === 60) {
      command(room, carrier, 'stage')
      command(room, carrier, 'throttle', 0)
    }
    room.step()
  }
  return { room, a, b, step }
}
