import { clamp } from './orbital-math.ts'
import type { Touchdown } from './impact.ts'
import { createSessionState, snapshot, type SessionOptions } from './session-state.ts'
import { createDispatch } from './commands.ts'
import { measure, step } from './sim.ts'
import { dockedTick, capture } from './docking.ts'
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
  const canAutoExecute = options.canAutoExecute ?? (() => true)
  if (state.f?.node?.armed && !canAutoExecute()) {
    state.f.node.armed = false
    state.warp = 1
  }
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
      const losses = f.finLosses?.length ?? 0
      const n = f.stages.length,
        b = f.b,
        orbit = f.orbit
      const coast =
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
      const dt = Math.min(
        remaining,
        coast && state.warp >= 100 ? 0.5 : 1 / 60,
        f.node?.armed ? Math.max(0, f.node.at - f.t) : Infinity,
      )
      step(f, dt, state.steer, state.yaw, state.bank, state)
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
          } else if (f.node.tracking && trackBurn(f)) {
            state.warp = 1
            stop = true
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
      if (stop) break
    }
  }
  return {
    state,
    dispatch: createDispatch({ state, emit, clearNode, resetAxes, canAutoExecute }),
    tick,
    snapshot: () => snapshot(state),
    subscribe(fn: Listener) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
