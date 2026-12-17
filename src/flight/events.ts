import type { Flight } from './sim.ts'
import { required } from '../required.ts'
import { coastPumps } from './pump.ts'
import { departurePhase, planTransfer } from './moon-transfer.ts'
import { measure } from './sim.ts'
import { period } from './maneuvers.ts'
import { coastPeaks, conicAt, nextCoastEvent, past, type CoastEvent } from './trajectory.ts'

// Move a ship along its conic. Pumps keep running while the engines are off.
export function coastFlight(f: Flight, dt: number) {
  if (!(dt > 0)) return f
  coastPumps(f.stages, dt)
  const { end, alt, speed } = coastPeaks(f, dt)
  f.peak = Math.max(f.peak, alt)
  f.topSpeed = Math.max(f.topSpeed, speed)
  Object.assign(f, end)
  f.t += dt
  return f
}

// Find when the moon will meet the far apsis. Bracket the crossing, since the
// phase runs unevenly around an eccentric parking orbit.
function departure(f: Flight, horizon: number) {
  const target = required(f.transfer).target
  const phase = (wait: number) =>
    planTransfer({ ...f, ...conicAt(f, wait), t: f.t + wait, transfer: null }, target)?.phase
  let low = 0,
    before = phase(0)
  // With no plan the flight director gives up at once.
  if (before === undefined || Math.abs(before) < departurePhase) return 0
  const stride = period(f) / 48
  for (let i = 1; i < 2000 && low < horizon; i++) {
    let high = stride * i
    const after = phase(high)
    if (after === undefined) return high
    if (before < 0 && after >= 0 && after - before < Math.PI) {
      for (let j = 0; j < 50; j++) {
        const mid = (low + high) / 2
        if ((phase(mid) ?? 0) < 0) low = mid
        else high = mid
      }
      return high
    }
    low = high
    before = after
  }
  return low
}

function guidanceWait(f: Flight, horizon: number) {
  const x = f.transfer
  if (!x) return Infinity
  if (x.leg === 'Wait') return departure(f, horizon)
  if (x.leg === 'Window') return required(x.depart) - f.t
  if (x.leg === 'Capture' || x.leg === 'Insertion') return required(x.eta) - f.t
  if (x.leg === 'Cruise') return required(x.eta) + 100 - f.t
  if (x.leg === 'Solar') return required(x.eta) + 86400 - f.t
  return Infinity
}

// Pause a descending impact trajectory while the pilot can still brake.
function warningWait(f: Flight, floor: number) {
  const gap = (t: number) => {
    const m = measure(conicAt(f, t))
    return m.vr < 0 ? m.alt - f.b.H - Math.max(1000, -120 * m.vr) : Infinity
  }
  let low = 0
  for (let i = 1; i <= 64; i++) {
    let high = (floor * i) / 64
    if (gap(high) <= 0) {
      for (let j = 0; j < 50; j++) {
        const mid = (low + high) / 2
        if (gap(mid) <= 0) high = mid
        else low = mid
      }
      return high
    }
    low = high
  }
  return floor
}

// What will next change this ship's path, and in how long? A wait of zero for
// air asks for the integrator because the ship is already in it.
export function nextEvent(f: Flight, horizon: number): CoastEvent {
  let event = nextCoastEvent(f, f.t, horizon, f.b.R + f.b.H + 1000)
  if (event.kind === 'air' && event.wait) {
    if (!f.transfer && measure(f).pe < 0) event = { wait: warningWait(f, event.wait), kind: 'warning' }
    // Clear the threshold so rounding cannot ask the same question again.
    event.wait += past
  }
  const burn = Math.max(0, guidanceWait(f, event.wait))
  return burn < event.wait ? { wait: burn, kind: 'burn' } : event
}
