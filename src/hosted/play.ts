import type { PilotChange } from './api.ts'
import * as v from 'valibot'
import { finite, record } from '../validation.ts'
import { delivered, report, startReports } from './browser-reports.ts'
import type { AppState } from '../app/profile.ts'
import type { Runtime } from '../app/controllers.ts'
import type { Registry } from '../fleet/registry.ts'

export async function openPlay(id: string) {
  const session: unknown = await (await fetch('/session')).json()
  if (!record(session) || typeof session.view !== 'string' || !id) return null
  startReports(session.reports)
  const headers = { 'X-Apogee-View': session.view }
  const response = await fetch('/system/open?' + new URLSearchParams({ id }), { method: 'POST', headers })
  // The server has already reported its own failure.
  if (!response.ok) return null
  // A truncated reply fails the same check as one with missing fields.
  const body: unknown = await response.json().catch(() => null)
  const result = v.safeParse(
    v.object({
      run: v.string(),
      system: v.object({
        id: v.literal(id),
        name: v.string(),
        pilot: v.string(),
        primaryColor: v.nullable(v.picklist(['red', 'blue', 'green'])),
        theme: v.picklist(['cobalt', 'mint', 'coral', 'violet']),
        mode: v.picklist(['career', 'sandbox']),
        systemTime: v.pipe(v.number(), v.finite()),
        scale: v.picklist([0.65, 1, 1.25, 'full']),
        rotation: v.boolean(),
      }),
    }),
    body,
  )
  if (!result.success) {
    report('browser', 'play.open', new Error('Unexpected solar system'))
    await delivered()
    return null
  }
  const { system, run } = result.output
  const runHeaders = { ...headers, 'X-Apogee-Run': run }
  async function updatePilot(change: PilotChange) {
    const response = await fetch('/pilot', {
      method: 'POST',
      headers: runHeaders,
      body: new URLSearchParams(change),
    })
    return response.ok
  }
  return { system, headers: runHeaders, updatePilot }
}

export function followSystem(
  play: NonNullable<Awaited<ReturnType<typeof openPlay>>>,
  s: AppState,
  runtime: Runtime,
  vessels: Registry,
  refresh: () => void,
  notify: (text: string) => void,
) {
  let sequence = 0
  let failed = false
  let closed = false
  let away = document.hidden
  async function sync() {
    if (closed) return
    const step = ++sequence
    const { epoch, f } = runtime.session.state
    const ground = !f && s.view !== 'map' && !runtime.sortie
    const workshop = runtime.workshop ?? s
    const params = new URLSearchParams({
      sequence: String(step),
      ground: String(ground),
      away: String(away),
      progress: String(Math.max(0, (f ? epoch + f.t : vessels.clock) - play.system.systemTime)),
      scale: String(workshop.scale),
      rotation: String(workshop.rotation),
    })
    try {
      const result = await fetch('/system/save?' + params, {
        method: 'POST',
        headers: play.headers,
        keepalive: true,
      })
      if (step !== sequence) return
      if ([401, 403, 409].includes(result.status)) {
        closed = true
        location.replace(result.status === 409 ? '/systems' : '/')
        return
      }
      if (!result.ok) throw Error()
      const clock: unknown = await result.json()
      if (!finite(clock)) throw Error()
      if (failed) notify('Solar system reconnected')
      failed = false
      if (step === sequence && !s.f && vessels.syncClock(clock)) refresh()
    } catch {
      if (!failed && step === sequence) notify('Connection lost · Retrying solar system sync')
      failed = true
    }
  }
  // Map preview is speculative. Only the actual flight contributes warped seconds.
  const pulse = () => void sync()
  window.setInterval(() => {
    if (!document.hidden) pulse()
  }, 5000)
  function visibility(hidden: boolean) {
    if (away === hidden) return
    away = hidden
    pulse()
  }
  document.addEventListener('visibilitychange', () => visibility(document.hidden))
  window.addEventListener('pagehide', () => visibility(true))
  window.addEventListener('pageshow', () => visibility(document.hidden))
  pulse()
  return pulse
}
