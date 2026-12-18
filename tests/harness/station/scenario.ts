import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import { entryVehicle, entrySequence } from './entry.ts'
import { installStation } from './station.ts'
import { impactSequence, daylight } from './breakup.ts'
import { measure } from '../../../src/flight/sim.ts'
import { required } from '../../../src/required.ts'
import { place } from '../../../src/vehicle/assembly.ts'
import { design, parts } from '../../../src/vehicle/parts.ts'
import { command } from '../launch/mission.ts'

const formation = [
  [0, 0, 0],
  [48, 42, -18],
  [54, -40, 17],
  [102, 6, 28],
  [-55, 32, 6],
  [-48, -35, -21],
  [4, 76, 16],
  [10, -78, -8],
]

// Circular observer orbits above and below the station. Different radii
// keep the observers apart even as their relative orbital phases change.
const observers = [
  [-330, 320, 260],
  [390, -320, -270],
  [620, 470, -520],
  [-230, -470, 350],
  [10, 620, 140],
  [45, -620, -165],
]

export function stationRun(
  room: FlightRoom,
  pilot: Member,
  mode: 'flyby' | 'crash' | 'entry' | 'descent' | 'station' | 'impacts' = 'impacts',
) {
  const descent = mode === 'descent'
  const entry = mode === 'entry' || descent
  const crash = mode === 'crash' || mode === 'flyby'
  const manual = mode === 'station' || crash
  const crew = [pilot, ...formation.slice(1).map(() => room.join())]
  const surge = required(parts.utility.find((part) => part.shape === 'rcs' && part.force === 1500))
  const ships = crew.map((m, i) => {
    const config = design({
      tank: i % 2 ? 15 : 13,
      engine: i === 0 || i % 2 ? 16 : 14,
      boost: 0,
      fins: 0,
      upper: null,
      paint: i % 6,
    })
    command(room, m, 'launch', {
      site: 2,
      config:
        mode === 'entry' && i === 7
          ? entryVehicle()
          : [0.25, 0.75].reduce(
              (ship, at) => required(place(ship, surge, { host: 1, angle: 0, at }, 4)),
              config,
            ),
    })
    const f = required(m.session.state.f)
    const [x, y, z] =
      crash && i === 0
        ? [-170, 20, mode === 'flyby' ? 22 : 0]
        : i === 7 && mode === 'entry'
          ? [210, 30, -85]
          : (manual || descent) && i === 7
            ? [300, 0, 0]
            : formation[i]
    Object.assign(f, {
      x,
      y: f.b.R + (entry ? 46000 : 200000) + y,
      z,
      vy: entry ? -380 : 0,
      vz: 0,
      pitch: entry ? Math.atan2(2100 - f.b.spin * (f.b.R + 46000), -380) : Math.PI / 2,
      rcs: true,
      throttle: 0,
      thrust: 0,
      orbit: !entry,
      phase: entry ? 'Descent' : 'In orbit',
    })
    f.vx = entry ? 2100 : measure(f).circular + (crash && i === 0 ? 18 : 0)
    if (crash && i > 0 && i < 7) {
      const [along, altitude, north] = observers[i - 1]
      const radius = f.b.R + 200000 + altitude
      const speed = Math.sqrt(f.b.mu / radius)
      f.x = 300 + along
      f.z = north
      f.y = Math.sqrt(radius ** 2 - f.x ** 2 - f.z ** 2)
      const horizontal = Math.hypot(f.x, f.y)
      f.vx = (speed * f.y) / horizontal
      f.vy = (-speed * f.x) / horizontal
    }
    daylight(f, f)
    return f
  })
  // Setup commands predate the socket. The browser sends sequence 1 first.
  pilot.ack = 0
  if (crash || descent)
    return installStation(room, crew[7], ships[7], crash ? 8 : 6, crash ? 'crash' : 'descent').step
  if (entry) return entrySequence(room, crew[7])
  const step = manual ? installStation(room, crew[7], ships[7]).step : impactSequence(room, ships, pilot.id)
  // Wing pilots separate gently with the same RCS commands as a human.
  return () => {
    step()
    for (let i = 1; i < crew.length; i++) {
      if (ships[i].end || (manual && i === 7)) continue
      const age = room.tick - 60 * i
      if (age === 0 || age === 240) command(room, crew[i], 'slide', age === 0 ? (i % 2 ? 1 : -1) : 0)
    }
  }
}
