import type { FlightRoom, Member } from '../../../src/cooperative/room.ts'
import type { Released } from '../../../src/flight/separation.ts'
import { rotate } from '../../../src/flight/rotation.ts'
import { measure, type Flight } from '../../../src/flight/sim.ts'
import { required } from '../../../src/required.ts'
import { geometry, partOf, place } from '../../../src/vehicle/assembly.ts'
import { design, parts, type StackNode } from '../../../src/vehicle/parts.ts'
import { localScale } from '../../../src/world/ground.ts'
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

function daylight(f: Flight, p: Pick<Flight, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>) {
  const v = rotate(f.b, { x: p.vx, y: p.vy, z: p.vz }, 7200)
  Object.assign(p, rotate(f.b, p, 7200), { vx: v.x, vy: v.y, vz: v.z })
}

// Initial conditions immediately after the joints have failed. Opposite
// modules carry equal mass and opposite ejection momentum in the station frame.
export function stationField(f: Flight) {
  const modules: Released[] = []
  let seed = 417
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
  const r = f.b.R + 200000
  for (let i = 0; i < 96; i++) {
    const nodes: StackNode[] = [{ slot: 'tank', index: [2, 10, 13, 7, 15, 11, 18, 8][i % 8], sides: [] }]
    if (i % 3 === 0) nodes.push({ slot: 'engine', index: i % 2 ? 11 : 2, sides: [] })
    const hardware = nodes.map((n) => partOf(n))
    const height = geometry({ nodes }).height / localScale
    const angle = (i * Math.PI) / 16 + 0.1 * random()
    const d = 21 + random() * 98
    const x = ((i % 6) - 2.5) * 39 + random() * 14
    const y = d * Math.cos(angle),
      z = d * Math.sin(angle)
    const kick = 0.004 + 0.014 * random()
    for (const sign of [-1, 1]) {
      const piece: Released = {
        nodes,
        rank: i + 1,
        anchor: { x: 0, y: 0, z: 0 },
        length: height,
        radius: Math.max(...hardware.map((p) => p.diameter)) / (2 * localScale),
        mass: hardware.reduce((m, p) => m + p.dry, 0),
        impact: Math.min(...hardware.map((p) => p.impact)),
        x: 300 + sign * x,
        y: r + sign * y,
        z: sign * z,
        vx: Math.sqrt(f.b.mu / r) - 12 + sign * x * kick,
        vy: sign * y * kick,
        vz: sign * z * kick,
        pitch: random() * Math.PI,
        yaw: random() * Math.PI,
        bank: random() * Math.PI,
        rate: (random() - 0.5) * 0.65,
        rollRate: random() - 0.5,
        yawRate: (random() - 0.5) * 0.5,
        fuel: 0,
        force: 0,
        isp: 0,
        age: 0,
      }
      daylight(f, piece)
      modules.push(piece)
    }
  }
  return modules
}

export function stationRun(room: FlightRoom, pilot: Member) {
  const crew = [pilot, ...formation.slice(1).map(() => room.join())]
  const surge = required(parts.utility.find((part) => part.shape === 'rcs' && part.force === 1500))
  const ships = crew.map((m, i) => {
    const config = design({
      tank: i % 2 ? 15 : 13,
      engine: i % 2 ? 16 : 14,
      boost: 0,
      fins: 0,
      upper: null,
      paint: i % 6,
    })
    command(room, m, 'launch', {
      site: 2,
      config: required(place(config, surge, { host: 1, angle: 0, at: 0.5 }, 4)),
    })
    const f = required(m.session.state.f)
    const [x, y, z] = formation[i]
    Object.assign(f, {
      x,
      y: f.b.R + 200000 + y,
      z,
      vy: 0,
      vz: 0,
      pitch: Math.PI / 2,
      rcs: true,
      throttle: 0,
      thrust: 0,
      orbit: true,
      phase: 'In orbit',
    })
    f.vx = measure(f).circular
    daylight(f, f)
    return f
  })
  const lead = ships[0]
  // Setup commands predate the socket. The browser sends sequence 1 first.
  pilot.ack = 0
  room.debris.retain({ ...lead, released: stationField(lead) }, Number.MAX_SAFE_INTEGER)
  // Wing pilots separate gently with the same RCS commands as a human.
  return () => {
    for (let i = 1; i < crew.length; i++) {
      if (ships[i].end) continue
      const age = room.tick - 60 * i
      if (age === 0 || age === 240) command(room, crew[i], 'slide', age === 0 ? (i % 2 ? 1 : -1) : 0)
    }
  }
}
