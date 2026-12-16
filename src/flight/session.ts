import type { Walk } from './eva.ts'
export { isCheckpoint, parseCheckpoint } from './checkpoint.ts'
import { required } from '../required.ts'
import type { Touchdown } from './impact.ts'
import type { Flight } from './sim.ts'
import type { Body, Scale } from '../world/system.ts'
import type { Design } from '../vehicle/parts.ts'
import { liftX } from '../world/spaceport.ts'
import { rcsSupply } from './rcs.ts'
import { availableThrust, engines } from './propulsion.ts'
import { closestSite } from '../world/terra.ts'
import { planRoute, routeDt, routeStep } from './routes.ts'
import { station, canDock, dockedTick, dockStep, rendezvous } from './docking.ts'
import { jumpOff, stepEva, newWalk, nearbyActions, packCapacity, packFuel } from './eva.ts'
import { rotateLanded } from './rotation.ts'
import { unlocked } from '../progress/program.ts'
import { stageHardware, stageSequence, moveAction } from '../vehicle/staging.ts'
import { canDeployGear, startGuide, guidanceStep } from './expedition.ts'
import { burn, sequence, canPlan, circularize, cost, period, timeToAngle } from './maneuvers.ts'
import { design, crewed, launchDesign } from '../vehicle/parts.ts'
import {
  stableOrbit,
  system,
  build,
  stats,
  start,
  step,
  stage,
  measure,
  transferStep,
  planTransfer,
  clamp,
} from './sim.ts'

export function performanceAt(config: Design, body: Body) {
  const stack = build(config),
    performance = stats(stack)
  const ratio = availableThrust(engines(stack), body.rho) / (performance.mass * body.gravity)
  return { ...performance, ratio, stack }
}

interface SessionData {
  epoch: number
  offset: number
  rotation: boolean
  scale: Scale
  tick: number
  count: number
  pause: boolean
  warp: number
  steer: number
  trim: number
  lift: number
  slide: number
  heave: number
  surge: number
  yaw: number
  bank: number
  pending?: { site: number; config: Design; auto: boolean }
}
export interface SessionState extends SessionData {
  bodies: Body[]
  f: Flight | null
}
// Version 1 saves can predate EVA propellant, translation controls and fitted parachutes.
type ExtraAxes = 'lift' | 'slide' | 'heave' | 'surge'
type Recovery = 'parachute' | 'chutes' | 'podSeparator' | 'chuteDeployed'
type SavedWalk = Omit<Walk, 'propellant' | 'rcs'> & Partial<Pick<Walk, 'propellant' | 'rcs'>>
export interface Checkpoint extends Omit<SessionData, ExtraAxes>, Partial<Pick<SessionData, ExtraAxes>> {
  version: number
  flight:
    | (Omit<Flight, 'b' | 'bodies' | 'transfer' | 'walk' | Recovery> &
        Partial<Pick<Flight, Recovery>> & {
          walk?: SavedWalk
          body: number
          transfer: (Omit<NonNullable<Flight['transfer']>, 'target'> & { target: number }) | null
        })
    | null
}
export interface SessionOptions {
  scale?: Scale
  rotation?: boolean
  offset?: number
  epoch?: number
  checkpoint?: Checkpoint
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export interface Command {
  type: string
  value?: unknown
}
export type Session = ReturnType<typeof createSession>
export interface FlightEvent extends Partial<Touchdown> {
  type: string
  tick: number
  time: number
  body?: number
  message?: string
  seconds?: number
  previous?: number
  result?: string
  leg?: string | null
  kg?: number
  at?: number
  dv?: number
  remaining?: number
  site?: string
  target?: number
  altitude?: number
}
type Listener = (event: FlightEvent) => void

export function restoreFlight(flight: NonNullable<Checkpoint['flight']>, bodies: Body[]): Flight {
  const { body, transfer, walk, ...values } = flight
  const hardware = stageHardware(values.config)
  const legacy = values.parachute == null && !values.fieldTrip
  if (legacy && !hardware.chutes.length)
    hardware.chutes.push({ index: 0, copies: 1, group: 1, offset: 0, deployed: false, open: 0, torn: false })
  if (legacy || !values.chutes) {
    values.chutes = hardware.chutes
    const main = values.chutes.find((p) => p.index === 0)
    if (main)
      Object.assign(main, {
        deployed: values.chuteDeployed ?? !!values.chute,
        torn: !!values.chuteTorn,
        open: values.chute || 0,
        offset: values.chuteOffset ?? main.offset,
      })
  }
  // Older guidance used an automatic entry phase. Resume on the same trajectory.
  if (values.guidance && ['Entry', 'Parachute'].includes(values.guidance)) delete values.guidance
  return {
    // Flights launched before recovery packs were introduced carried a built-in canopy.
    ...hardware,
    ...values,
    ...(walk && { walk: { ...walk, propellant: packFuel(walk), rcs: walk.rcs ?? false } }),
    parachute: values.parachute ?? (legacy || hardware.parachute),
    podSeparator: values.podSeparator ?? (legacy || hardware.podSeparator),
    chuteDeployed: values.chuteDeployed ?? !!values.chute,
    bodies,
    b: bodies[body],
    transfer: transfer ? { ...transfer, target: bodies[transfer.target] } : null,
  }
}

// The only clock and command processor for a flight. No wall clock, controls,
// rendering or persistence here. Every tick advances exactly 1/60 real seconds.
export function createSession({
  scale = 1,
  rotation = false,
  offset = 0,
  epoch = 0,
  checkpoint,
}: SessionOptions = {}) {
  if (checkpoint && checkpoint.version !== 1) throw Error('Unsupported flight snapshot')
  const saved = checkpoint && structuredClone(checkpoint)
  offset = saved?.offset ?? offset
  const bodies = system(saved?.scale ?? scale, saved?.rotation ?? rotation, offset)
  epoch = saved?.epoch ?? epoch
  for (const b of bodies.slice(1)) {
    b.epoch = epoch
    b.phase += b.rate * epoch
  }
  const state: SessionState = {
    bodies,
    epoch,
    offset,
    rotation: saved?.rotation ?? rotation,
    scale: saved?.scale ?? scale,
    // Only restore persisted fields. Live bodies and flight references belong to this session.
    tick: saved?.tick ?? 0,
    f: saved?.flight ? restoreFlight(saved.flight, bodies) : null,
    ...(saved?.pending && { pending: saved.pending }),
    count: saved?.count ?? 0,
    pause: saved?.pause ?? false,
    warp: saved?.warp ?? 1,
    steer: saved?.steer ?? 0,
    trim: saved?.trim ?? 0,
    lift: saved?.lift ?? 0,
    slide: saved?.slide ?? 0,
    heave: saved?.heave ?? 0,
    surge: saved?.surge ?? 0,
    yaw: saved?.yaw ?? 0,
    bank: saved?.bank ?? 0,
  }
  const listeners = new Set<Listener>()
  function emit(type: string, extra: Partial<FlightEvent> = {}) {
    const event = {
      type,
      tick: state.tick,
      time: state.f?.t ?? 0,
      body: state.f?.b.id ?? state.pending?.site,
      ...extra,
    }
    for (const listen of listeners) listen(event)
  }
  function snapshot(): Checkpoint {
    const { bodies: _bodies, f, ...rest } = state
    let flight: Checkpoint['flight'] = null
    if (f) {
      const { b, bodies: _system, transfer, ...fields } = f
      flight = {
        ...fields,
        body: b.id,
        transfer: transfer ? { ...transfer, target: transfer.target.id } : null,
      }
    }
    return structuredClone({ ...rest, version: 1, flight })
  }
  function clearNode(message?: string) {
    if (!state.f?.node) return
    delete state.f.node
    state.warp = 1
    if (message) emit('nodeRemoved', { message })
  }
  function resetAxes() {
    state.steer = state.trim = state.yaw = state.bank = 0
    state.slide = state.heave = state.surge = state.lift = 0
    if (state.f) delete state.f.jets
  }
  function manual() {
    if (state.f?.node?.armed) clearNode('Manual control · maneuver cancelled')
    const f = required(state.f)
    f.auto = false
    if (f.guidance) {
      delete f.dock
      delete f.guidance
      f.throttle = 0
    }
    f.transfer = null
    if (state.warp > 5) state.warp = 1
  }
  function dispatch({ type, value }: Command): boolean {
    const f = state.f
    if (type === 'fieldTrip') {
      if (f || state.count) return false
      if (!value || typeof value !== 'object' || !('config' in value)) return false
      state.f = start(bodies, 2, design(value.config), false, true)
      Object.assign(state.f, {
        fieldTrip: true,
        landed: true,
        eva: true,
        walk: { ...newWalk(), x: liftX },
        phase: 'Field survey',
        throttle: 0,
        touchdown: { speed: 0 },
      })
      emit('fieldTrip')
      return true
    }
    if (type === 'launch') {
      if (
        f ||
        state.count ||
        !value ||
        typeof value !== 'object' ||
        !('site' in value) ||
        typeof value.site !== 'number' ||
        !('config' in value) ||
        !Number.isInteger(value.site) ||
        !bodies[value.site] ||
        [0, 4].includes(value.site)
      )
        return false
      const config = launchDesign(value.config)
      if (
        !config ||
        !unlocked(config, 'tier' in value && typeof value.tier === 'number' ? value.tier : Infinity)
      )
        return false
      if (performanceAt(config, bodies[value.site]).ratio <= 1) return false
      state.pending = { site: value.site, config, auto: !('auto' in value) || value.auto !== false }
      state.count = 180
      emit('countdown', { seconds: 3 })
      return true
    }
    if (type === 'cancel' && state.count) {
      state.count = 0
      delete state.pending
      emit('cancelled')
      return true
    }
    if (!f || f.end) return false
    if (f.docked && !['pause', 'undock', 'refuel'].includes(type)) return false
    if (f.landed && f.eva && (type === 'steer' || type === 'trim') && finite(value)) {
      state[type] = clamp(value, -1, 1)
      return true
    }
    if (type === 'rcs' && !f.eva) {
      if (state.pause || f.landed || f.capsule || !rcsSupply(f.stages).fuel) return false
      f.rcs = !f.rcs
      state.slide = state.heave = state.surge = 0
      delete f.jets
      return true
    }
    if (type === 'slide' || type === 'heave' || type === 'surge') {
      if (!finite(value) || state.pause || f.landed || f.capsule || (!f.rcs && value)) return false
      if (value) {
        manual()
        state.warp = 1
        f.align = false
        f.hold = null
      }
      state[type] = clamp(value, -1, 1)
      return true
    }
    if (type === 'rcs' || type === 'lift' || type === 'refillPack') {
      if (!f.landed || !f.eva || !f.walk || state.pause) return false
      if (type === 'refillPack') {
        if (!nearbyActions(f).some((item) => item.action === type)) return false
        f.walk.propellant = packCapacity
      } else if (type === 'rcs') {
        if (!packFuel(f.walk)) return false
        f.walk.rcs = !f.walk.rcs
        state.lift = 0
      } else {
        if (!finite(value) || (!f.walk.rcs && value)) return false
        state.lift = clamp(value, -1, 1)
      }
      return true
    }
    if (type === 'jump') {
      if (!f.landed || !f.eva || !f.walk || state.pause || f.walk.jump) return false
      jumpOff(f, state)
      return true
    }
    if (f.landed && !['pause', 'relaunch', 'eva', 'sample'].includes(type)) return false
    if (
      f.eva &&
      (type === 'eva' || type === 'sample') &&
      !nearbyActions(f).some((item) => item.action === type)
    )
      return false
    if (f.capsule && !f.landed && ['pilot', 'throttle', 'trim'].includes(type)) return false
    switch (type) {
      case 'dock': {
        if (!canDock(f)) return false
        const dock = rendezvous(f)
        if (!dock) return false
        f.dock = dock
        f.guidance = 'Phasing'
        f.hold = null
        f.align = false
        state.pause = false
        resetAxes()
        state.warp = 2000
        break
      }
      case 'undock': {
        if (!f.docked) return false
        f.docked = false
        const p = station(f)
        f.vx += (f.x - p.x) * 0.04
        f.vy += (f.y - p.y) * 0.04
        f.vz += f.z * 0.04
        delete f.dock
        f.phase = 'In orbit'
        emit('undock', { message: 'Undocked · Drifting clear of Meridian' })
        break
      }
      case 'refuel': {
        if (!f.docked || f.stationFuel == null || f.stationFuel <= 0) return false
        const tank = f.stages.find((t) => t.full - t.fuel >= 1)
        if (!tank) return false
        const kg = Math.min(tank.full - tank.fuel, f.stationFuel)
        if (kg < 1) return false
        tank.fuel += kg
        f.stationFuel -= kg
        emit('refueled', { kg, message: Math.round(kg) + ' kg transferred' })
        break
      }
      case 'gear':
        if (!canDeployGear(f)) return false
        f.gear = !f.gear
        break
      case 'land':
      case 'return':
        if (!startGuide(f, type)) return false
        state.pause = false
        resetAxes()
        state.warp = type === 'land' ? 25 : 500
        break
      case 'relaunch':
        if (!f.landed || f.eva || f.capsule || stats(f.stages).thrust <= stats(f.stages).mass * f.b.gravity)
          return false
        // Canopies collapse on the surface. Fired packs are spent.
        for (const pack of f.chutes) if (pack.deployed) pack.open = 0
        f.chutes = f.chutes.filter((p) => !p.deployed)
        f.chuteDeployed = f.chuteTorn = false
        f.chute = 0
        Object.assign(f, {
          landed: false,
          gear: false,
          auto: value !== false,
          throttle: 1,
          phase: 'Ascent',
          yaw: 0,
          bank: 0,
        })
        state.pause = false
        state.warp = f.auto ? 10 : 1
        emit('liftoff')
        break
      case 'eva': {
        if (!f.landed || f.fieldTrip || !crewed(f.config)) return false
        f.eva = !f.eva
        state.lift = state.steer = state.trim = 0
        f.walk = newWalk()
        break
      }
      case 'sample':
        if (!f.eva) return false
        if (f.b.id === 2) {
          const site = closestSite(f)
          f.findings ??= []
          f.findings.push(site.id)
          f.fieldSamples = (f.fieldSamples ?? 0) + 1
          emit('sample', { message: site.finding, site: site.id })
          return true
        }
        f.samples.push(f.b.id)
        emit('sample', { message: f.b.name + ' sample secured' })
        break
      case 'pause':
        if (value != null && typeof value !== 'boolean') return false
        state.pause = value ?? !state.pause
        resetAxes()
        break
      // No value cycles through the rates. 'up' and 'down' step without wrapping
      // from any current rate, including the ones guidance picks. 1 returns to
      // real time.
      case 'warp': {
        if (f.docked) return false
        const rates = [
          1,
          5,
          10,
          25,
          ...(!f.throttle && !f.auto && measure(f).alt > f.b.H + 1000 ? [100, 500, 1000, 5000] : []),
        ]
        if (value === 1) state.warp = 1
        else if (value === 'up') state.warp = rates.find((rate) => rate > state.warp) ?? state.warp
        else if (value === 'down') state.warp = rates.findLast((rate) => rate < state.warp) ?? 1
        else state.warp = rates[(rates.indexOf(state.warp) + 1) % rates.length]
        break
      }
      case 'appendNode': {
        if (!canPlan(f) || !f.node || f.node.armed) return false
        const legs = sequence(f)
        const { cursor, prediction, dv } = legs[legs.length - 1]
        if (legs.length >= 6 || dv < 0.001 || !stableOrbit(f.b, prediction.result)) return false
        required(cursor.node).next = {
          at: period(prediction.after) / 2,
          prograde: 0,
          radial: 0,
          normal: 0,
          armed: false,
        }
        break
      }
      case 'node': {
        if (!canPlan(f) || f.node?.armed || state.trim) return false
        const cursor = f.node ? required(sequence(f).at(-1)).cursor : f
        const node = cursor.node ?? {
          prograde: 0,
          normal: 0,
          radial: 0,
          at: f.t + period(f) / 4,
          armed: false,
        }
        if (value) {
          if (typeof value !== 'object' || !('axis' in value) || !('amount' in value)) return false
          const { axis, amount } = value
          if (!finite(amount)) return false
          if (axis === 'angle') node.at = cursor.t + timeToAngle(cursor, amount)
          else if (axis === 'eta') node.at = cursor.t + clamp(amount, 0.1, period(cursor))
          else if (
            (axis === 'prograde' || axis === 'normal' || axis === 'radial') &&
            Math.abs(amount) <= 100000
          )
            node[axis] = amount
          else return false
        }
        cursor.node = node
        state.warp = 1
        break
      }
      case 'circularize':
        if (!f.node || f.node.armed || !canPlan(f)) return false
        {
          const cursor = required(sequence(f).at(-1)).cursor
          Object.assign(required(cursor.node), circularize(cursor))
        }
        break
      case 'execute': {
        if (!f.node || f.node.armed || !canPlan(f)) return false
        const legs = sequence(f)
        if (legs.some((leg) => leg.dv < 0.001) || legs[legs.length - 1].cursor.node?.next) return false
        const dv = legs[legs.length - 1].total
        if (!(dv >= 0.001 && dv <= stats(f.stages).dv)) return false
        resetAxes()
        f.node.armed = true
        state.pause = false
        state.warp = clamp(Math.ceil((f.node.at - f.t) / 5), 1, 5000)
        emit('nodeArmed', { at: f.node.at, dv })
        break
      }
      case 'disarm':
        if (!f.node?.armed) return false
        f.node.armed = false
        state.warp = 1
        break
      case 'removeNode':
        if (!f.node) return false
        if (f.node.next && !f.node.armed && sequence(f).length > 1)
          delete required(required(sequence(f).at(-2)).cursor.node).next
        else clearNode()
        break
      case 'pilot':
        if (f.guidance) manual()
        if (value) clearNode('Maneuver cancelled · orbit assist engaged')
        f.transfer = null
        f.auto = !!value
        f.hold = null
        f.align = false
        state.warp = 1
        resetAxes()
        break
      case 'wheels':
        if (state.pause) return false
        f.wheels = f.wheels === false
        break
      case 'hold':
        if (typeof value !== 'string' || !['prograde', 'retrograde', 'up', 'down', 'free'].includes(value))
          return false
        manual()
        state.steer = 0
        f.align = false
        f.hold = value === 'free' ? null : value
        break
      case 'steer':
      case 'yaw':
      case 'bank':
      case 'trim':
      case 'throttle':
        if (!finite(value)) return false
        if (value || type === 'throttle') manual()
        if ((type === 'throttle' || type === 'trim') && value > 0)
          clearNode('Maneuver cancelled · manual thrust')
        if (type === 'throttle') f.throttle = clamp(value)
        else state[type] = clamp(value, -1, 1)
        if ((type === 'steer' || type === 'yaw') && value) {
          f.hold = null
          f.align = false
        }
        break
      case 'staging':
        if (!moveAction(f, value)) return false
        emit('stagingChanged')
        break
      case 'stageLock':
        f.stageLocked = !f.stageLocked
        emit('stagingChanged')
        break
      case 'stage': {
        if (state.pause || f.stageLocked) return false
        const group = stageSequence(f).find((row) => row.length)
        if (!group) return false
        if (f.transfer || f.guidance) manual()
        if (f.node?.armed) clearNode('Maneuver cancelled · staging')
        const messages = []
        const stack = f.stages
        const before = stack.length
        const coreRunning = stack[0].airStart === false
        // Firing an upper joint releases everything below it, including
        // lower stages whose commands were moved later in the sequence.
        const target = Math.min(before, ...group.flatMap((a) => (a.kind === 'drop' ? [a.rank] : [])))
        while (!f.capsule && stack.length > target) {
          stage(f)
          messages.push(f.event)
          f.thrust = 0
        }
        const dropped = target < before
        if (dropped && !f.capsule) {
          const active = stack[0]
          if (!active.armed && !(coreRunning && target === before - 1)) active.waiting = true
          delete active.armed
        }
        for (const a of group) {
          if (a.kind === 'deploy') {
            required(f.chutes.find((p) => p.index === a.pack)).deployed = true
            f.chuteDeployed = true
            messages.push(a.part + ' deployed')
          }
          if (a.kind !== 'ignite' || a.rank > target) continue
          const index = target - a.rank
          if (index === 0) delete stack[0].waiting
          else if (index === 1 && stack[0].airStart !== undefined) {
            stack[0].airStart = false
            stack[0].early = false
          } else {
            // A covered nozzle cannot fire through the attached stage.
            stack[index].armed = true
            messages.push(a.part + ' armed until separation')
            continue
          }
          messages.push(a.part + ' activated')
        }
        if (dropped && stack[0].waiting) {
          f.auto = false
          messages.push('Coasting')
        }
        f.event = ''
        emit(dropped ? 'staged' : 'stagingChanged', {
          remaining: stack.length,
          message: messages.join(' · '),
        })
        break
      }
      case 'route': {
        if (!finite(value)) return false
        const target = bodies[value]
        const plan = target && planRoute(f, target)
        if (!plan || plan.dv + plan.capture + plan.correction > stats(f.stages).dv) return false
        f.transfer = { ...plan, origin: f.b.id, target, route: true, leg: 'Window', eta: plan.depart }
        f.hold = null
        state.pause = false
        resetAxes()
        state.warp = Math.max(1, Math.ceil((plan.depart - f.t) / 6))
        emit('transfer', { target: value, leg: 'Window' })
        break
      }
      case 'transfer': {
        if (!finite(value)) return false
        const target = bodies[value],
          plan = target && planTransfer(f, target)
        if (!plan || stats(f.stages).dv < plan.dv) return false
        f.transfer = { leg: 'Wait', target }
        f.hold = null
        state.pause = false
        resetAxes()
        f.throttle = 0
        state.warp = 250
        emit('transfer', { target: value, leg: 'Wait' })
        break
      }
      case 'abort':
        if (!f.transfer && !f.guidance) return false
        delete f.dock
        delete f.guidance
        f.transfer = null
        state.warp = 1
        f.throttle = 0
        emit('abort', { message: 'Guidance stopped' })
        break
      default:
        return false
    }
    return true
  }
  function tick(limit = Infinity) {
    if (state.pause || state.f?.end) return
    state.tick++
    if (state.count) {
      state.count--
      if (!state.count) {
        const { site, config, auto } = required(state.pending)
        state.f = start(bodies, site, config, auto)
        delete state.pending
        emit('launch')
      } else if (state.count % 60 === 0) emit('countdown', { seconds: state.count / 60 })
      return
    }
    const f = state.f
    if (!f) return
    if (f.docked) {
      dockedTick(f)
      return
    }
    if (f.landed) {
      f.t += 1 / 60
      rotateLanded(f, 1 / 60)
      if (f.eva) stepEva(f, state)
      return
    }
    f.throttle = clamp(f.throttle + (state.trim * 0.7) / 60)
    let remaining = Math.min(limit, state.warp / 60)
    while (remaining > 1e-9 && !f.end) {
      const auto = f.auto,
        n = f.stages.length,
        b = f.b,
        guide = f.guidance,
        leg = f.transfer?.leg,
        orbit = f.orbit
      const coast =
        !f.auto &&
        !f.throttle &&
        !state.steer &&
        !state.bank &&
        !state.yaw &&
        !state.slide &&
        !state.heave &&
        !state.surge &&
        (f.node?.armed || measure(f).alt > f.b.H + 1000)
      if (!coast && state.warp > 25) {
        remaining = 1 / 60
        state.warp = 1
      }
      // Stop the integrator at the exact burn time, even at maximum warp.
      const dt = f.transfer?.route
        ? routeDt(f, remaining)
        : Math.min(
            remaining,
            coast && state.warp >= 100 ? 0.5 : 1 / 60,
            f.node?.armed ? Math.max(0, f.node.at - f.t) : Infinity,
            f.dock && guide !== 'Approach'
              ? Math.max(0, required(guide === 'Phasing' ? f.dock.depart : f.dock.arrival) - f.t)
              : Infinity,
          )
      if (f.transfer?.route) routeStep(f, dt)
      else if (f.dock) dockStep(f, dt)
      else if (f.guidance) guidanceStep(f, dt)
      else if (f.transfer) transferStep(f, dt)
      else step(f, dt, state.steer, state.yaw, state.bank, state)
      if (!f.rcs) state.slide = state.heave = state.surge = 0
      remaining -= dt
      let stop = false
      if (f.node) {
        if (b !== f.b || !canPlan(f)) {
          clearNode('Maneuver cancelled · orbit changed')
          stop = true
        } else if (f.t >= f.node.at - 1e-8) {
          if (f.node.armed) {
            const dv = cost(f.node)
            const next = f.node.next
            const ok = burn(f)
            clearNode()
            if (ok && next && f.orbit) {
              f.node = { ...next, at: f.t + next.at, armed: true }
              state.warp = clamp(Math.ceil(next.at / 5), 1, 5000)
            }
            emit(ok ? 'burn' : 'nodeRemoved', {
              dv,
              message: ok
                ? 'Maneuver complete · ' + dv.toFixed(1) + ' m/s'
                : 'Maneuver cancelled · insufficient fuel',
            })
            stop = true
          } else f.node.at += period(f)
        }
      }
      if (!f.landed && !f.end && f.stages.length !== n) emit('staged', { remaining: f.stages.length })
      if (f.orbit && !orbit) emit('orbit', { altitude: measure(f).alt })
      if (b !== f.b) emit('encounter', { previous: b.id })
      if (leg !== f.transfer?.leg)
        emit('transfer', { leg: f.transfer?.leg ?? null, target: f.transfer?.target.id })
      if (f.event) {
        emit('notice', { message: f.event })
        f.event = ''
      }
      if (f.end) {
        emit('ended', { result: f.end })
        break
      }
      if (f.docked) {
        state.warp = 1
        emit('docked')
        break
      }
      if (f.landed) {
        state.warp = 1
        resetAxes()
        if (f.b.id === 2) f.fieldAngle = measure(f).angle
        emit('landed', f.touchdown)
        break
      }
      if (guide !== f.guidance) {
        const warp: Record<string, number> = {
          Intercept: 250,
          Approach: 5,
          'Lunar escape': 500,
          Homebound: 2000,
          Descent: 25,
          Touchdown: 5,
        }
        state.warp = warp[f.guidance ?? ''] ?? 1
        break
      }
      if (stop) break
      if (leg !== f.transfer?.leg || f.auto !== auto || b !== f.b) {
        state.warp = f.transfer?.route
          ? Math.max(
              1,
              Math.ceil(
                (required(f.transfer.leg === 'Escape' ? f.transfer.escape : f.transfer.eta) - f.t) / 9,
              ),
            )
          : f.transfer?.leg === 'Cruise'
            ? Math.min(5000, Math.ceil((required(f.transfer.eta) - f.t) / 1000) * 100)
            : f.transfer
              ? 1000
              : 1
        break
      }
    }
  }
  return {
    state,
    dispatch,
    tick,
    snapshot,
    subscribe(fn: Listener) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
