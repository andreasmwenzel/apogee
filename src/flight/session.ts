import { advanceClock } from './clock.ts'
import { advanceReleased, advanceWreckOrigin } from './separation.ts'
import { lifetime } from './wreck.ts'
import { clamp } from './orbital-math.ts'
import type { Touchdown } from './impact.ts'
import { createSessionState, snapshot, type SessionOptions } from './session-state.ts'
import { lookAhead } from './encounter.ts'
import { FlightHistory } from './history.ts'
import { createDispatch, type Command } from './commands.ts'
import { measure, step, type Maneuver, type FlightExperiment } from './sim.ts'
import { dockedTick, capture } from './docking.ts'
import { maxPhysics, onRails, railsLimit, railsRates, railsStep } from './warp.ts'
import { stepEva } from './eva.ts'
import { rotateLanded } from './rotation.ts'
import { burn, burnWarp, canPlan, cost, period, trackBurn } from './maneuvers.ts'

export type Session = ReturnType<typeof createSession>
export interface FlightEvent extends Partial<Touchdown> {
  type: string
  tick: number
  time: number
  body?: number
  message?: string
  previous?: number
  result?: string
  kg?: number
  at?: number
  dv?: number
  partId?: string
  remaining?: number
  site?: string
  altitude?: number
}
type Listener = (event: FlightEvent) => void

// The host supplies 60 ticks per real second. Only simulation time is warped.
export function createSession(options: SessionOptions = {}) {
  const state = createSessionState(options)
  // An external clock supplies one fixed tick at a time, including across a burn.
  const maneuverRate = options.externalClock ? () => 1 : burnWarp
  const canAutoExecute = options.canAutoExecute ?? (() => true)
  if (state.f?.node?.armed && !canAutoExecute()) {
    state.f.node.armed = false
    state.warp = 1
  }
  const history = options.record && new FlightHistory(options.record)
  history?.begin(state)
  const listeners = new Set<Listener>()
  function emit(type: string, extra: Partial<FlightEvent> = {}) {
    const event = {
      type,
      tick: state.tick,
      time: state.f?.t ?? 0,
      body: state.f?.b.id,
      ...extra,
    }
    history?.event(event)
    for (const listen of listeners) listen(event)
    if (type === 'nodeRemoved' || (type === 'burn' && !state.f?.node)) delete state.f?.meeting
  }
  function clearNode(message?: string) {
    if (!state.f?.node && !state.f?.manualBurn) return
    delete state.f.node
    delete state.f.manualBurn
    state.warp = 1
    if (message) emit('nodeRemoved', { message })
  }
  function resetAxes() {
    state.steer = state.trim = state.yaw = state.bank = 0
    state.slide = state.heave = state.surge = state.lift = 0
    if (state.f) delete state.f.jets
  }
  function advance(limit = Infinity, experiment?: FlightExperiment) {
    if (state.pause) return
    if (state.f?.end) {
      // Keep the mission result frozen while detached bodies finish their flight.
      const f = state.f
      if (f.released) {
        const dt = Math.min(limit, 1 / 60)
        advanceClock(f, dt)
        advanceWreckOrigin(f, dt)
        advanceReleased(f, dt, undefined, experiment)
      }
      return
    }
    state.tick++
    const f = state.f
    if (!f) return
    // A ship held by a port or the ground turns in closed form at any rate.
    if (f.eva) state.warp = 1
    if (f.docked) {
      const dt = Math.min(limit, state.warp / 60)
      dockedTick(f, dt)
      advanceReleased(f, dt, undefined, experiment)
      return
    }
    if (f.landed) {
      const dt = Math.min(limit, state.warp / 60)
      advanceClock(f, dt)
      advanceReleased(f, dt, undefined, experiment)
      if (f.wreck && f.t - f.wreck.time > lifetime) delete f.wreck
      rotateLanded(f, dt)
      if (f.eva) stepEva(f, state)
      return
    }
    // Armed burns choose their own rates. A pilot's rails rate steps down
    // as the ship descends.
    const automatic = !!f.node?.armed
    if (onRails(state.warp) && !automatic) {
      const ceiling = railsLimit(f)
      if (state.warp > ceiling) state.warp = railsRates.findLast((rate) => rate <= ceiling) ?? 1
    }
    let remaining = Math.min(limit, state.warp / 60)
    while (remaining > 1e-9 && !f.end) {
      // Trim once per real-time step so physics warp repeats the same path.
      if (state.trim) f.throttle = clamp(f.throttle + state.trim * 0.7 * Math.min(remaining, 1 / 60))
      const rolling = !!f.landing
      const losses = f.finLosses?.length ?? 0
      const n = f.stages.length,
        b = f.b,
        orbit = f.orbit
      const coast =
        !rolling &&
        !f.throttle &&
        !state.steer &&
        !state.bank &&
        !state.yaw &&
        !state.slide &&
        !state.heave &&
        !state.surge &&
        (f.node?.armed || measure(f).alt > f.b.H + 1000)
      if (!coast && state.warp > maxPhysics) {
        remaining = 1 / 60
        state.warp = 1
      }
      // Stop the integrator at the exact burn time, even at maximum warp.
      const at = f.node?.armed || f.node?.tracking ? f.node.at : Infinity
      const until = Math.min(remaining, Math.max(0, at - f.t))
      let dt = Math.min(until, 1 / 60)
      const rails = coast && onRails(state.warp)
      const traffic = dt > 0 ? options.traffic?.(state, rails ? Math.min(until, lookAhead) : dt) : undefined
      const local = traffic?.observers ? { ...experiment, observers: traffic.observers } : experiment
      const fly = (dt: number) => step(f, dt, state.steer, state.yaw, state.bank, state, local)
      // Bound the cost of a close formation even at maximum solo warp.
      if (rails && traffic?.physicalLimit) {
        history?.interaction()
        if (state.warp > traffic.physicalLimit) {
          state.warp = traffic.physicalLimit
          remaining = Math.min(remaining, state.warp / 60)
          if (f.node) f.node.armed = false
          if (!traffic.warning)
            emit('notice', {
              message: (state.warp === 10 ? 'Dense debris' : 'Nearby traffic') + ' · ' + state.warp + '×',
            })
        }
      }
      if (traffic?.warning) {
        state.warp = 1
        remaining = dt
        if (f.node) f.node.armed = false
        emit('notice', { message: traffic.warning })
      }
      // A node already due is handled below without a zero-length step.
      if (dt <= 0) dt = 0
      else if (rails && !traffic?.physicalLimit)
        dt = railsStep(f, options.traffic ? Math.min(until, lookAhead) : until, fly)
      else fly(dt)
      if (!f.rcs) state.slide = state.heave = state.surge = 0
      remaining -= dt
      const contact = traffic?.resolve(dt)
      let stop = !!contact
      if (contact) {
        history?.interaction()
        state.warp = 1
        clearNode()
        emit('contact', { message: contact })
      }
      if (f.landing && !rolling && (f.node || f.manualBurn)) clearNode('Maneuver ended')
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
              state.warp = maneuverRate(next.at)
            }
            emit(ok ? 'burn' : 'nodeRemoved', {
              dv,
              message: ok
                ? 'Maneuver complete · ' + dv.toFixed(1) + ' m/s'
                : 'Maneuver cancelled · insufficient fuel',
            })
            stop = true
          } else if (f.node.tracking && trackBurn(f)) {
            // At real time finish the fractional tick so every shared vessel
            // stays on the room clock. A long solo warp stops at the node.
            stop = state.warp > 1
            state.warp = 1
          } else f.node.at += period(f)
        }
      }
      if (b !== f.b || f.end || f.landed || f.capsule) {
        delete f.dock
        if (f.manualBurn) clearNode('Maneuver ended')
      } else if (f.dock && capture(f)) {
        clearNode()
        resetAxes()
      }
      if (!f.landed && !f.end && f.stages.length !== n) emit('staged', { remaining: f.stages.length })
      if (f.orbit && !orbit) emit('orbit', { altitude: measure(f).alt })
      if (b !== f.b) emit('encounter', { previous: b.id })
      for (let i = losses; i < (f.finLosses?.length ?? 0); i++) {
        const partId = f.finLosses?.[i].id
        emit('finLost', { partId, message: 'Fin lost · root overload · ' + partId })
      }
      if (f.event) {
        emit('notice', { message: f.event })
        f.event = ''
      }
      if (f.end) {
        emit('ended', { result: f.end })
        break
      }
      if (f.landing && !rolling) {
        state.warp = 1
        resetAxes()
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
        emit('landed', f.touchdown)
        break
      }
      if (b !== f.b) {
        state.warp = 1
        break
      }
      if (stop && !options.externalClock) break
    }
  }
  const dispatch = createDispatch({ state, emit, clearNode, resetAxes, canAutoExecute, maneuverRate })
  return {
    state,
    dispatch(command: Command) {
      const accepted = dispatch(command)
      if (accepted) history?.accepted(state, command)
      return accepted
    },
    tick(this: void, limit = Infinity, experiment?: FlightExperiment) {
      if (state.pause) return
      if (history && (experiment || limit !== Infinity)) {
        history.flush(state, 'external')
        advance(limit, experiment)
        history.restart(state)
        return
      }
      advance(limit, experiment)
      history?.advanced(state)
    },
    // The plan depends on another vessel. Replay from the resulting
    // maneuver without querying a fleet that may have changed since.
    planMeeting(target: string, node: Maneuver) {
      const f = state.f
      if (!f || !canPlan(f) || f.node) return false
      history?.flush(state, 'rendezvous')
      delete f.dock
      f.node = structuredClone(node)
      f.meeting = target
      state.warp = 1
      history?.restart(state)
      return true
    },
    restartHistory: () => history?.restart(state),
    flushHistory: (reason: string) => history?.flush(state, reason),
    snapshot: () => snapshot(state),
    subscribe(fn: Listener) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
