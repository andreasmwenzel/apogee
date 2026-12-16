import { required } from '../required.ts'
import { clamp } from './orbital-math.ts'
import { finite } from '../validation.ts'
import { liftX } from '../world/spaceport.ts'
import { closestSite } from '../world/terra.ts'
import { unlocked } from '../progress/program.ts'
import { design, crewed, launchDesign } from '../vehicle/parts.ts'
import { stageSequence, moveAction } from '../vehicle/staging.ts'
import { rcsSupply } from './rcs.ts'
import { performanceAt, stats, stage } from './propulsion.ts'
import { planTransfer } from './moon-transfer.ts'
import { planRoute, routeCost } from './routes.ts'
import { station, canDock, rendezvous } from './docking.ts'
import { jumpOff, newWalk, nearbyActions, packCapacity, packFuel } from './eva.ts'
import { canDeployGear, startGuide } from './expedition.ts'
import { sequence, canPlan, circularize, period, timeToAngle } from './maneuvers.ts'
import { stableOrbit, start, measure } from './sim.ts'
import type { FlightEvent } from './session.ts'
import type { SessionState } from './session-state.ts'

export interface Command {
  type: string
  value?: unknown
}

interface CommandContext {
  state: SessionState
  emit: (type: string, extra?: Partial<FlightEvent>) => void
  clearNode: (message?: string) => void
  resetAxes: () => void
}

export function createDispatch({ state, emit, clearNode, resetAxes }: CommandContext) {
  const { bodies } = state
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
  return function dispatch({ type, value }: Command): boolean {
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
        if (!plan || routeCost(plan) > stats(f.stages).dv) return false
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
}
