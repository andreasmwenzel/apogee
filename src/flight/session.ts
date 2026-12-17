import { required } from '../required.ts'
import { clamp } from './orbital-math.ts'
import type { Touchdown } from './impact.ts'
import { createSessionState, snapshot, type SessionOptions } from './session-state.ts'
import { createDispatch } from './commands.ts'
import { enterSphere, measure, stableOrbit, step, type Flight } from './sim.ts'
import { dockedTick, dockStep } from './docking.ts'
import { stepEva } from './eva.ts'
import { rotateLanded } from './rotation.ts'
import { guidanceStep } from './expedition.ts'
import { directTransfer, transferStep } from './moon-transfer.ts'
import { past, type CoastEvent } from './trajectory.ts'
import { coastFlight, nextEvent } from './events.ts'
import { directRoute, routeDt, routeStep } from './routes.ts'
import { burn, burnWarp, canPlan, cost, period } from './maneuvers.ts'

export type Session = ReturnType<typeof createSession>
export interface FlightEvent extends Partial<Touchdown> {
  type: string
  tick: number
  time: number
  body?: number
  message?: string
  previous?: number
  result?: string
  leg?: string | null
  kg?: number
  at?: number
  dv?: number
  partId?: string
  remaining?: number
  site?: string
  target?: number
  altitude?: number
}
type Listener = (event: FlightEvent) => void

// The host supplies 60 ticks per real second. Only simulation time is warped.
export function createSession(options: SessionOptions = {}) {
  const state = createSessionState(options)
  const listeners = new Set<Listener>()
  function emit(type: string, extra: Partial<FlightEvent> = {}) {
    const event = {
      type,
      tick: state.tick,
      time: state.f?.t ?? 0,
      body: state.f?.b.id,
      ...extra,
    }
    for (const listen of listeners) listen(event)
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
  const moment = (f: Flight) => ({
    auto: f.auto,
    b: f.b,
    guide: f.guidance,
    leg: f.transfer?.leg,
    orbit: f.orbit,
    stages: f.stages.length,
    losses: f.finLosses?.length ?? 0,
  })
  // Tell observers what changed since that moment.
  function announce(f: Flight, was: ReturnType<typeof moment>) {
    if (!f.landed && !f.end && f.stages.length !== was.stages) emit('staged', { remaining: f.stages.length })
    if (f.orbit && !was.orbit) emit('orbit', { altitude: measure(f).alt })
    if (was.b !== f.b) emit('encounter', { previous: was.b.id })
    if (was.leg !== f.transfer?.leg)
      emit('transfer', { leg: f.transfer?.leg ?? null, target: f.transfer?.target.id })
    for (let i = was.losses; i < (f.finLosses?.length ?? 0); i++) {
      const partId = f.finLosses?.[i].id
      emit('finLost', { partId, message: 'Fin lost · root overload · ' + partId })
    }
    if (f.event) {
      emit('notice', { message: f.event })
      f.event = ''
    }
  }
  function legWarp({ transfer, t }: Flight) {
    if (!transfer) return 1
    const left = (at?: number) => required(at) - t
    if (transfer.route)
      return Math.max(1, Math.ceil(left(transfer.leg === 'Escape' ? transfer.escape : transfer.eta) / 9))
    return transfer.leg === 'Cruise' ? Math.min(5000, Math.ceil(left(transfer.eta) / 1000) * 100) : 1000
  }
  // Bring a parked ship to its next event and act on it. Nothing happens to
  // it in between, so there are no ticks to run.
  function handleEvent(event: CoastEvent) {
    const f = required(state.f)
    const was = moment(f)
    coastFlight(f, event.wait)
    enterSphere(f, event)
    if (f.b !== was.b) delete f.node
    if (f.transfer?.route) directRoute(f)
    else if (f.transfer) directTransfer(f)
    f.orbit = stableOrbit(f.b, measure(f))
    f.achieved ||= f.orbit
    f.phase = f.orbit ? 'In orbit' : 'Coasting'
    announce(f, was)
    if (f.b !== was.b || f.transfer?.leg !== was.leg) state.warp = legWarp(f)
  }
  function tick(limit = Infinity) {
    if (state.pause || state.f?.end) return
    state.tick++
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
      const was = moment(f)
      const { auto, b, guide, leg } = was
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
      const wake = f.transfer && coast ? Math.max(past, nextEvent(f, remaining).wait) : Infinity
      const dt = f.transfer?.route
        ? Math.min(wake, routeDt(f, remaining))
        : Math.min(
            remaining,
            coast && state.warp >= 100 ? 0.5 : 1 / 60,
            wake,
            f.node?.armed ? Math.max(0, f.node.at - f.t) : Infinity,
            f.dock && guide !== 'Approach'
              ? Math.max(0, required(guide === 'Phasing' ? f.dock.depart : f.dock.arrival) - f.t)
              : Infinity,
          )
      // dt stops at the instant a guided transfer acts, as it does when parked.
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
              state.warp = burnWarp(next.at)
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
      announce(f, was)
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
        state.warp = legWarp(f)
        break
      }
    }
  }
  return {
    state,
    dispatch: createDispatch({ state, emit, clearNode, resetAxes }),
    tick,
    handleEvent,
    snapshot: () => snapshot(state),
    subscribe(fn: Listener) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
