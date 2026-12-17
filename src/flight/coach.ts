import { plumbed, pipeSeconds } from './pipe-flow.ts'
import { hasPump, secondsToSideEmpty } from './pump.ts'
import type { Flight, Measurement } from './sim.ts'
import { stageSequence } from '../vehicle/staging.ts'
import { G0, clamp, measure, orbitTarget, rad, stats, wrap } from './sim.ts'

export const flightModes = { manual: 'Manual', coach: 'Coached', assist: 'Orbit assist' }

const km = (m: number) => (m / 1000).toFixed(1) + ' km'
const outbound = (f: Flight) => f?.origin === 2 && f.b.id === 2 && !f.achieved && !f.capsule && !f.fieldTrip

// Keep the last commanded cutoff, not the zero throttle imposed by an impact.
// This small history also survives a save midway through an ascent.
export function trackAscent(f: Flight) {
  if (!outbound(f) || f.end) return
  const log: NonNullable<Flight['ascentLog']> = (f.ascentLog ??= {})
  const stage = f.stages[0]
  if ((log.count ?? 0) > f.stages.length && (log.fraction ?? 0) > 0.05)
    log.discarded = Math.round((log.fraction ?? 0) * 100)
  log.count = f.stages.length
  log.fraction = stage.fuel / stage.full
  if (f.throttle > 0) {
    if (log.cutAt === undefined) return
    if ((log.cutAp ?? 0) >= 0.94 * orbitTarget(f.b, f.config) && measure(f).alt >= f.b.H) log.inserting = true
    delete log.cutAt
    delete log.cutAp
    return
  }
  if (log.cutAt === undefined) {
    const m = measure(f)
    log.cutAt = m.alt
    log.cutAp = m.ap
  }
}

export function impactAdvice(f: Flight) {
  if (!outbound(f) || f.end !== 'Impact') return
  const log = f.ascentLog
  const target = orbitTarget(f.b, f.config)
  if (log?.cutAt != null && log.cutAp != null && log.cutAp < f.b.H && f.stages[0].fuel > 0)
    return (
      'You cut thrust at ' +
      Math.round(log.cutAt).toLocaleString('en-US') +
      ' m. Keep burning until Ap reaches ' +
      km(target) +
      '.'
    )
  if (log?.discarded)
    return (
      'You dropped a stage with ' +
      log.discarded +
      '% fuel left. Wait for the Stage cue to keep that propellant.'
    )
  if (!f.stages[0].fuel && f.stages.length > 1)
    return 'The active stage ran dry. Press Space to separate and use the next engine.'
  if (f.peak < f.b.H)
    return (
      'Climb vertically first. Follow the pitch marker east and keep thrust on until Ap reaches ' +
      km(target) +
      '.'
    )
  return (
    'Your path still crossed the atmosphere. Burn east near the high point until Pe clears ' + km(f.b.H) + '.'
  )
}

export function manualCue(f: Flight, m: Measurement) {
  if (!outbound(f) || f.auto || f.end || f.guidance || f.transfer || f.node) return
  const stage = f.stages[0]
  if (stage.waiting) {
    const next = stageSequence(f).find((row) => row.length)
    if (next?.some((a) => a.kind === 'ignite' && a.rank === f.stages.length))
      return { title: 'Ignition ready', prompt: 'Space · Activate ' + stage.part, urgent: true }
  }
  if (stage.early && stage.airStart)
    return { title: 'Core ready', prompt: 'Space · Ignite core before separation' }
  if (!stage.fuel)
    return f.stages.length > 1
      ? { title: 'Stage now', prompt: 'Space · Drop ' + stage.name.toLowerCase(), urgent: true }
      : { title: 'Fuel depleted', prompt: 'No powered stages left.' }
  if (!Number.isFinite(m.ap))
    return { title: 'Escape path', prompt: 'X · Cut thrust to coast', urgent: !!f.throttle }
  const target = orbitTarget(f.b, f.config)
  const coast =
    f.ascentLog?.inserting || m.ap >= target || ((f.ascentLog?.cutAp ?? 0) >= target && m.ap > target * 0.94)
  if (!coast && m.alt < target * 0.94) {
    const pitch = Math.round(76 * clamp((m.alt - 1400) / (target * 0.4)) ** 0.78)
    const seconds = plumbed(f.stages)
      ? pipeSeconds(f.stages, f.throttle)
      : hasPump(f.stages)
        ? secondsToSideEmpty(f.stages, f.throttle)
        : (stage.fuel * G0 * stage.isp) / (stage.force * f.throttle)
    const prompt = !f.throttle
      ? 'Z · Restore thrust'
      : seconds < 6 && f.stages.length > 1
        ? 'Stage in ' + Math.ceil(seconds) + ' s'
        : 'Cut at Ap ' + km(target)
    return { title: pitch ? 'Turn east' : 'Hold vertical', pitch, prompt, urgent: !f.throttle }
  }
  // Estimate the gravity loss over a horizontal burn as orbital speed builds.
  const { mass, thrust } = stats(f.stages)
  const fraction = clamp(m.vt / m.circular)
  const loss = (m.g * (1 - fraction) * (2 + fraction)) / 3
  const acceleration = thrust / mass
  const duration = Math.max(0, m.circular - m.vt) / acceleration
  const wait = (m.vr - loss * duration) / Math.max(0.01, m.g * (1 - fraction ** 2))
  if (wait > 1 && !f.ascentLog?.inserting)
    return f.throttle
      ? { title: 'Cut thrust', prompt: 'X · Coast to the high point', pitch: 90, urgent: true }
      : { title: 'Coast east', prompt: 'Burn in ~' + Math.ceil(wait) + ' s', pitch: 90 }
  const up = clamp((loss * duration - m.vr) / Math.max(1, duration), 0, acceleration * 0.6)
  const pitch = Math.round(90 - Math.atan2(up, acceleration) / rad)
  return f.throttle
    ? { title: 'Raise periapsis', prompt: 'Cut when Pe clears ' + km(f.b.H), pitch }
    : { title: 'Burn east', prompt: 'Z · Full thrust now', pitch, urgent: true }
}

export function pitchGuide(f: Flight, pitch: number) {
  const error = wrap(f.pitch - pitch * rad) / rad
  // Remaining rotation as the SAS damps the current rate after release.
  const projected = error + f.rate / (2.3 * rad)
  const steer = projected > 2 ? -1 : projected < -2 ? 1 : 0
  return { error, projected, steer }
}
