import type { Flight, Measurement } from '../flight/sim.ts'
import type { LaunchResult, Job } from '../campaign/types.ts'
import type { Design } from '../vehicle/parts.ts'
import { required } from '../required.ts'
import { createSession } from '../flight/session.ts'
import { performanceAt } from '../flight/propulsion.ts'
import { clamp, measure, rad, stats } from '../flight/sim.ts'
import { engines } from '../flight/propulsion.ts'
import { epochs } from '../world/ephemeris.ts'
import { design } from '../vehicle/parts.ts'

export const routes = [
  { altitude: 70000, offset: epochs.dawn, width: 10, tolerance: 13 },
  { altitude: 100000, offset: epochs.dusk, width: 7, tolerance: 9 },
  { altitude: 135000, offset: epochs.night, width: 4, tolerance: 5 },
]

export interface AscentView {
  view: 'pad'
  breakup?: number
  site: number
  config: Design
  zoom: number
  camera: { zoom: number; azimuth: number; tilt: number }
  bodies: Flight['bodies']
  scale: number
  rotation: boolean
  pause: boolean
  readonly f: Flight | null
  readonly count: number
  warp: number
}
function authority(f: Flight) {
  const stages = f.stages
  const mass = stages.reduce((sum, s) => sum + s.dry + s.fuel, 0)
  let thrust = 0
  for (const stage of engines(stages)) thrust += stage.force
  return thrust / mass
}

export function ascent(input: Partial<Design>, level: number, job: Partial<Job> = {}) {
  const route = { ...routes[level] }
  route.altitude += Math.round((job.shift || 0) * 4) * 1000
  const config = design(input)
  const session = createSession({ rotation: true, offset: route.offset })
  const s: AscentView = {
    view: 'pad',
    site: 2,
    config,
    zoom: 1,
    camera: { zoom: 1, azimuth: 0, tilt: 0 },
    bodies: session.state.bodies,
    scale: 1,
    rotation: true,
    pause: false,
    get f() {
      return session.state.f
    },
    get count() {
      return session.state.count
    },
    warp: 1,
  }
  const stack = performanceAt(config, s.bodies[2])
  const controls = { angle: 0, burn: false }
  let phase = 'ready',
    result: LaunchResult | undefined,
    last = 0,
    distance = 0,
    error = 0,
    deviation = 0,
    stagedAt = -Infinity
  function ignite() {
    if (phase !== 'ready') return
    if (!session.dispatch({ type: 'launch', value: { site: 2, config, auto: false } })) {
      finish(false, 'Insufficient thrust', 'Use the vehicle workshop to increase thrust or reduce mass.')
      return
    }
    phase = 'countdown'
  }
  function stage() {
    if (!s.f || !canStage()) return
    session.dispatch({ type: 'stage' })
    stagedAt = s.f.t
  }
  function canStage() {
    return (
      !!s.f &&
      (!!s.f.stages[0].waiting ||
        (s.f.stages.length > 1 &&
          (s.f.stages[0].fuel <= 0 || (phase === 'coast' && s.f.stages[0].airStart !== undefined))))
    )
  }
  function aim(m: Measurement) {
    return 76 * clamp((m.alt - 1400) / (route.altitude * 0.4)) ** 0.78
  }
  function guidance(f: Flight = required(s.f)) {
    const m = measure(f)
    const a = authority(f)
    // Average loss to gravity as horizontal speed rises to circular velocity.
    const ratio = clamp(m.vt / m.circular)
    const loss = (m.g * (1 - ratio) * (2 + ratio)) / 3
    const dv = m.circular - m.vt
    const burnTime = Math.max(0, dv) / Math.max(1, a)
    const start = (m.vr - loss * burnTime) / Math.max(0.1, m.g * (1 - ratio ** 2))
    return { m, a, dv, start, loss, burnTime, target: aim(m) }
  }
  function finish(success: boolean, headline: string, detail: string) {
    const dv = s.f ? stats(s.f.stages).dv : 0
    const precision = distance ? clamp(1 - error / distance) : 0
    const m = s.f && measure(s.f)
    const accuracy =
      success && m
        ? clamp(
            1 - (Math.abs(m.ap - route.altitude) + Math.abs(m.pe - route.altitude)) / (route.altitude * 0.55),
          )
        : 0
    const score = Math.round(40 * precision + 40 * accuracy + 20 * clamp(dv / (stack.dv * 0.45)))
    result = {
      success,
      turn: Math.round(precision * 100),
      dv,
      headline,
      detail,
      score: success ? score : 0,
      stats: [
        ['Turn', Math.round(precision * 100) + '%'],
        ['High point', m && Number.isFinite(m.ap) ? (m.ap / 1000).toFixed(1) + ' km' : '—'],
        ['Reserve', Math.round(dv) + ' m/s'],
      ],
    }
    phase = 'end'
    if (success) result.checkpoint = session.snapshot()
  }
  function tick() {
    if (phase === 'ready' || phase === 'end') return
    const f = s.f
    if (!f) {
      session.tick()
      const launched = session.state.f
      if (launched) {
        if (job.mass) required(launched.stages.at(-1)).dry += job.mass
        phase = 'climb'
      }
      return
    }
    const { m, a, dv, loss, burnTime, target } = guidance(f)
    if (f.t > 420)
      return finish(
        false,
        'Flight window closed',
        'Follow the marked pitch and keep thrust on through the final burn. Rebuild lighter if climb is slow.',
      )
    let desired = controls.angle
    let throttle = clamp(37 / Math.max(1, a))
    if (phase === 'climb' && m.ap >= route.altitude) phase = 'coast'
    if (phase === 'climb') {
      const gap = Math.abs(controls.angle - target)
      deviation = clamp(deviation + (gap > route.width + [9, 5, 2][level] ? 1 : -2) / 480)
      if (deviation >= 1)
        return finish(
          false,
          'Outside the flight corridor',
          controls.angle < target
            ? 'Pitch east earlier. Follow the green window with D or drag the white marker right.'
            : 'You turned too far east. Use A or drag left to keep your marker inside the green window.',
        )
      if (m.alt > 1400) {
        const d = Math.max(0, m.alt - last)
        distance += d
        error += d * clamp(Math.abs(controls.angle - target) / (route.width * 2))
      }
      last = m.alt
      if (m.alt > 1300 && m.vr < 0)
        return finish(
          false,
          'Climb stalled',
          'Keep the nose higher. Match the moving band before turning farther east.',
        )
    } else {
      if (phase === 'coast' && controls.burn && !canStage()) phase = 'burn'
      throttle = 0
      desired = 90
      if (phase === 'burn') {
        if (controls.burn) {
          const up = clamp(((loss * burnTime - m.vr) * 2) / Math.max(3, burnTime), -a * 0.55, a * 0.65)
          const side = Math.min(Math.sqrt(Math.max(0, a * a - up * up)), Math.max(3, dv * 0.45))
          desired = Math.atan2(side, up) / rad
          throttle = clamp(Math.hypot(up, side) / Math.max(1, a))
        } else if (!f.thrust && Math.abs(dv) <= route.tolerance && f.orbit) {
          if (Math.abs(m.alt - route.altitude) > route.width * 1500)
            return finish(
              false,
              'Wrong orbit',
              'Your orbit is stable, but too far below the target. Start the burn closer to the green window.',
            )
          return finish(
            true,
            'Orbit secured',
            'Stable orbit at ' +
              (m.pe / 1000).toFixed(1) +
              ' × ' +
              (m.ap / 1000).toFixed(1) +
              ' km. The path is clear for rendezvous.',
          )
        }
        if (dv < -route.tolerance)
          return finish(false, 'Burn too long', 'Cut thrust as soon as your speed reaches the green band.')
      }
      if (m.vr < -470 || (m.vr < 0 && m.alt < f.b.H))
        return finish(
          false,
          'Missed the burn',
          'Ignite earlier and keep burning until the speed marker reaches green.',
        )
    }
    if (!a && f.stages.length === 1 && (!f.orbit || Math.abs(dv) > route.tolerance))
      return finish(false, 'Propellant gone', 'Follow the turn more closely or fit a larger fuel tank.')
    if (phase === 'burn' && m.vr < -120 && m.alt < route.altitude * 0.73)
      return finish(
        false,
        'Below the corridor',
        'Wait for the ignition marker to enter the green window, then hold the burn.',
      )
    const pitch = desired * rad
    const steering = clamp((pitch - f.pitch) * 5 - f.rate * 1.7, -1, 1)
    // Closed-loop gimbal control damps angular velocity at the pilot's commanded pitch.
    session.dispatch({ type: 'steer', value: steering })
    session.dispatch({ type: 'throttle', value: throttle })
    session.tick()
    if (f.end)
      return finish(
        false,
        f.end,
        'Stay in the marked pitch corridor. Ease off the turn if you start losing altitude.',
      )
  }
  return {
    session,
    s,
    controls,
    route,
    ignite,
    stage,
    canStage,
    tick,
    guidance,
    get deviation() {
      return deviation
    },
    get stagedAt() {
      return stagedAt
    },
    get phase() {
      return phase
    },
    get result() {
      return result
    },
  }
}
