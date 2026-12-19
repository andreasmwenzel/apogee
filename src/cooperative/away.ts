import { propagate, vesselMode } from '../fleet/registry.ts'
import { leaveBlocker } from '../fleet/snapshot.ts'
import { advanceDetached } from '../flight/debris-field.ts'
import { step } from '../flight/sim.ts'
import type { FlightRoom } from './room.ts'

// Nobody is observing the system. Advance each vessel independently, without
// playing missed contacts or warping a powered ship through the atmosphere.
export function advanceEmpty(room: FlightRoom, seconds: number) {
  const ticks = Math.floor(seconds * 60)
  if (ticks <= 0) return
  room.rate = 1
  room.tick += ticks
  for (const { session } of room.members.values()) {
    const f = session.state.f
    if (!f || f.end) continue
    let remaining = ticks
    while (remaining > Math.max(0, ticks - 7200) && leaveBlocker(f) && !f.end) {
      session.tick()
      remaining--
    }
    if (remaining && !f.end) {
      session.dispatch({ type: 'throttle', value: 0 })
      let dt = remaining / 60
      while (dt > 0 && !f.end) {
        const mode = vesselMode(f)
        if (mode === 'surface' || mode === 'coast' || mode === 'docked') {
          propagate(f, mode, dt)
          break
        }
        const h = Math.min(
          dt,
          f.b.id === 0 ? 120 : Math.hypot(f.x, f.y, f.z) < f.b.R + f.b.H + 1000 ? 1 / 30 : 0.5,
        )
        step(f, h)
        dt -= h
      }
    }
  }
  room.debris.detached = room.debris.detached.filter((group) => advanceDetached(group, ticks / 60))
}
