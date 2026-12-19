import { advanceClock } from '../flight/clock.ts'
import { advanceWreckOrigin } from '../flight/separation.ts'
import { dt } from './model.ts'
import type { FlightExperiment } from '../flight/sim.ts'
import type { Command } from '../flight/commands.ts'
import { roomSession } from './session.ts'
import type { Update } from './protocol.ts'

// All times are room ticks. A checkpoint acknowledges a prefix of the local
// command stream. Rebuild the remaining suffix at its original input ticks.
export class Prediction {
  experiment?: FlightExperiment
  session = roomSession()
  tick = 0
  vessel?: number
  private rate = 1
  private coastWreck = false
  private lastSequence = 0
  private pending: { seq: number; tick: number; command: Command }[] = []
  get outstanding() {
    return this.pending.length
  }

  apply(seq: number, command: Command) {
    if (!Number.isSafeInteger(seq) || seq <= this.lastSequence || !this.session.dispatch(command))
      return false
    this.lastSequence = seq
    this.pending.push({ seq, tick: this.tick, command })
    return true
  }
  // Stop extrapolating after a stall. Wait for a checkpoint instead of
  // trying to catch up hundreds of physics steps in a single frame.
  target(at: number, elapsedMs: number, rate: number) {
    const target = at + Math.floor(Math.max(0, Math.min(500, elapsedMs)) * 0.06 * rate + 1e-9)
    return target - this.tick < 600 ? target : this.tick
  }
  advance(target: number) {
    if (!this.session.state.f) {
      this.tick = target
      return
    }
    while (this.tick < target) {
      const f = this.session.state.f
      // Only the server retains the bodies that keep this reference moving.
      if (this.coastWreck && f?.end && !f.released && !this.session.state.pause) {
        advanceClock(f, dt)
        advanceWreckOrigin(f, dt)
      } else this.session.tick(Infinity, this.experiment)
      this.tick++
    }
  }
  receive(msg: Update) {
    const vessel = msg.tracks.find((t) => t.id === msg.id)?.vessel
    const replaced = this.vessel !== vessel
    const target = replaced || this.rate !== msg.rate ? msg.tick : Math.max(this.tick, msg.tick)
    this.rate = msg.rate
    if (!msg.state) return 0
    this.coastWreck = !!msg.coastWreck
    this.lastSequence = Math.max(this.lastSequence, msg.ack)
    if (replaced) this.pending = []
    else while (this.pending.length && this.pending[0].seq <= msg.ack) this.pending.shift()
    const { f: before, bodies } = this.session.state
    if (!msg.state.flight && !before) {
      this.tick = msg.tick
      return 0
    }
    const next = roomSession({ checkpoint: msg.state })
    const f = next.state.f
    if (!replaced && before && f) {
      // Maps and renderers key geometry by immutable object identity.
      f.bodies = bodies
      f.b = bodies[f.b.id]
      f.config = before.config
      Object.assign(this.session.state, next.state, { bodies })
    } else this.session = next
    this.vessel = vessel
    this.tick = msg.tick
    for (const item of this.pending) {
      this.advance(Math.min(target, item.tick))
      this.session.dispatch(item.command)
    }
    this.advance(target)
    return target - msg.tick
  }
}
