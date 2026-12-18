import { compose, spine } from '../../src/vehicle/assembly.ts'
import { wind } from '../../src/flight/rotation.ts'
// The lab supplies the pump circuit. Flight still owns aerodynamics, fuel use,
// thrust, joint failure and motion. Nothing in the lab writes a pilot profile.
import { start, step, system, measure } from '../../src/flight/sim.ts'
import { structure } from '../../src/flight/structure.ts'
import { design } from '../../src/vehicle/parts.ts'

export const cases = {
  coast: { name: 'Aligned control', speed: 900, angle: 0, backup: false },
  load: { name: 'Off-axis entry', speed: 1600, angle: -0.55, backup: false },
  mirror: { name: 'Mirrored entry', speed: 1600, angle: 0.55, backup: false },
  backup: { name: 'Backup circuit', speed: 1600, angle: -0.55, backup: true },
}
export type Scenario = keyof typeof cases
export const scenarios = Object.keys(cases).filter((key): key is Scenario => Object.hasOwn(cases, key))
export const lastFrame = 240

export function rig(scenario: Scenario, config = design({ boost: 0 }), energy = 10000) {
  return flightRig(cases[scenario], config, energy)
}

export function flightRig(
  { speed, angle, backup }: Pick<typeof cases.load, 'speed' | 'angle' | 'backup'>,
  config = design({ boost: 0 }),
  energy = 10000,
) {
  const f = start(system(), 2, config, false)
  f.y += 16500
  // The rig specifies airspeed at the test altitude.
  f.vx = wind(f).x + speed
  f.vy = -180
  f.pitch = Math.atan2(speed, -180) + angle
  const roots = structure(f).fins
  const feeds = roots.slice(0, backup ? 2 : 1).map((root) => root.id)
  const initial = f.stages[0].fuel
  let joules = energy
  let volts = 0
  let delivery = 0
  function pump() {
    const live = structure(f).ids
    const connected = feeds.some((id) => live.has(id))
    const dt = 1 / 60
    const demand = 480 * dt
    const power = connected ? Math.min(joules, demand) : 0
    joules -= power
    volts = (28 * power) / demand
    delivery += (volts / 28 - delivery) * 0.3
    if (delivery < 1e-5) delivery = 0
    f.throttle = delivery * 0.25
  }
  function tick() {
    pump()
    step(f, 1 / 60)
  }
  function sample() {
    return {
      time: f.t,
      altitude: measure(f).alt,
      q: f.q,
      volts,
      delivery,
      used: initial - f.stages[0].fuel,
      thrust: f.thrust ?? 0,
      angle,
      rate: f.rate,
      backup,
      fins: roots.map(({ id, x }) => {
        const state = f.finState?.[id]
        const loss = f.finLosses?.find((o) => o.id === id)
        return {
          id,
          side: x > 0 ? 'Right' : 'Left',
          temperature: state?.temperature ?? loss?.temperature ?? 0,
          bend: state?.bend ?? 0,
          damage: state?.damage ?? 1,
          lost: loss?.time,
        }
      }),
    }
  }
  return { f, tick, sample, pump }
}

// Synthetic axial stacks keep one rigid body and one powered pump circuit.
// Each repeated tank carries a pair of independent fins.
export function fixture(size: number) {
  const c = design({ boost: 0 })
  const [pod, upperTank, upperEngine, tank, engine] = spine(c)
  const tanks = Array.from({ length: Math.floor((size - 4) / 3) }, () => structuredClone(tank))
  for (let i = 0; i < (size - 4) % 3; i++) tanks.push({ ...tank, sides: [] })
  return compose(c, [pod, upperTank, upperEngine, ...tanks, engine])
}
