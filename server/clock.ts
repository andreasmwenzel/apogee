import { checkpoint, openSystem, rename, setTheme, type SolarSystem } from '../src/hosted/api.ts'
import { connection, named } from './convex.ts'
import type { Identity } from './identity.ts'

// Only foreground play advances time. Bound a missed heartbeat so a suspended
// tab or a lost connection cannot advance the system for the whole absence.
export function systemClock(system: SolarSystem, start = performance.now()) {
  let last = start
  let time = system.systemTime
  let sequence = 0
  let running = false
  return (sample: URLSearchParams, now = performance.now()) => {
    const step = Number(sample.get('sequence'))
    const progress = Number(sample.get('progress'))
    const ground = sample.get('ground') === 'true'
    const size = sample.get('scale')
    const scale = size === 'full' ? size : Number(size)
    const rotation = sample.get('rotation')
    if (
      !Number.isSafeInteger(step) ||
      step <= sequence ||
      !Number.isFinite(progress) ||
      progress < 0 ||
      (scale !== 'full' && scale !== 0.65 && scale !== 1 && scale !== 1.25) ||
      (rotation !== 'true' && rotation !== 'false')
    )
      return null

    // The local integrator currently supplies elapsed simulation seconds,
    // including burns, automatic warp changes and pauses. Never count them twice.
    const elapsed = Math.min(10, Math.max(0, (now - last) / 1000))
    const flightTime = system.systemTime + progress
    const next = Math.max(flightTime, time + (running && ground ? elapsed : 0))
    if (next >= 253402300800) return null
    time = next
    last = now
    running = ground && sample.get('away') !== 'true'
    sequence = step
    return { sequence, systemTime: time, scale, rotation: rotation === 'true' } as const
  }
}

export async function startPlay(url: string, identity: Identity, id: string) {
  const run = crypto.randomUUID()
  const system = await named(openSystem, connection(url, identity).mutation(openSystem, { id, run }))
  if (!system) return null
  const sample = systemClock(system)
  return {
    system,
    run,
    async updatePilot(identity: Identity, fields: URLSearchParams) {
      if (fields.size !== 1) return false
      const displayName = fields.get('displayName')?.trim()
      const theme = fields.get('theme')
      const client = connection(url, identity)
      if (displayName && displayName.length <= 32 && !/\p{Cc}/u.test(displayName))
        return !!(await named(rename, client.mutation(rename, { displayName })))
      if (theme === 'cobalt' || theme === 'mint' || theme === 'coral' || theme === 'violet')
        return named(setTheme, client.mutation(setTheme, { theme }))
      return false
    },
    async save(identity: Identity, params: URLSearchParams) {
      const next = sample(params)
      if (!next) return null
      const saved = connection(url, identity).mutation(checkpoint, { ...next, run })
      if (!(await named(checkpoint, saved))) return null
      return next.systemTime
    },
  }
}
