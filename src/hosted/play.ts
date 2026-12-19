import type { PilotChange } from './api.ts'
import * as v from 'valibot'
import { finite, record } from '../validation.ts'
import { delivered, report, startReports } from './browser-reports.ts'
import { dialog, modal } from '../app/markup.ts'
import TransferControl from '../ui/dialogs/TransferControl.svelte'
import type { AppState } from '../app/profile.ts'
import type { Runtime } from '../app/controllers.ts'
import type { Registry } from '../fleet/registry.ts'

function confirmTransfer() {
  return new Promise<void>((resolve) => {
    modal.returnValue = ''
    modal.setAttribute('aria-labelledby', 'transfer-title')
    modal.addEventListener(
      'close',
      () => {
        modal.removeAttribute('aria-labelledby')
        if (modal.returnValue === 'transfer') resolve()
        else location.replace('/systems')
      },
      { once: true },
    )
    dialog(TransferControl)('', {})
  })
}

export async function openPlay(id: string) {
  const session: unknown = await (await fetch('/session')).json()
  if (!record(session) || typeof session.view !== 'string' || typeof session.url !== 'string' || !id)
    return null
  startReports(session.reports)
  const headers = { 'X-Apogee-View': session.view }
  const url = '/system/open?' + new URLSearchParams({ id })
  const request = async (extra: Record<string, string> = {}): Promise<unknown> => {
    const response = await fetch(url, { method: 'POST', headers: { ...headers, ...extra } })
    if (!response.ok) return undefined
    return response.json().catch(() => null)
  }
  let body = await request()
  while (record(body) && typeof body.transfer === 'string') {
    if (typeof body.theme === 'string') document.documentElement.dataset.theme = body.theme
    await confirmTransfer()
    body = await request({ 'X-Apogee-Transfer': body.transfer })
  }
  // The server has already reported its own failure.
  if (body === undefined) return null
  // A truncated reply fails the same check as one with missing fields.
  const result = v.safeParse(
    v.object({
      run: v.string(),
      system: v.object({
        id: v.literal(id),
        host: v.optional(v.boolean()),
        developerMode: v.optional(v.boolean()),
        isDeveloper: v.optional(v.boolean()),
        shared: v.optional(v.boolean()),
        hosting: v.optional(v.boolean()),
        allowRequests: v.optional(v.boolean()),
        playerId: v.string(),
        revision: v.number(),
        head: v.optional(v.string()),
        name: v.string(),
        pilot: v.string(),
        primaryColor: v.nullable(v.picklist(['red', 'blue', 'green'])),
        theme: v.picklist(['cobalt', 'mint', 'coral', 'violet']),
        mode: v.picklist(['career', 'sandbox']),
        systemTime: v.pipe(v.number(), v.finite()),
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
  return { system, headers: runHeaders, updatePilot, run, url: session.url }
}

export function followSystem(
  play: NonNullable<Awaited<ReturnType<typeof openPlay>>>,
  s: AppState,
  runtime: Runtime,
  vessels: Registry,

  notify: (text: string) => void,
  save: () => Promise<boolean>,
  markLeaving: () => void,
) {
  let sequence = 0
  let failed = false
  let closed = false
  let away = document.hidden
  async function sync(leaving = false) {
    if (closed) return
    if (leaving) closed = true
    const step = ++sequence
    const { epoch, f } = runtime.session.state
    // Before launch the browser counts pad and map time itself, including
    // warp. Only in the workshop does the server count real time.
    const ground = !f && !runtime.sortie && s.view === 'build'
    const params = new URLSearchParams({
      sequence: String(step),
      presence: 'true',
      ground: String(ground),
      away: String(away || leaving),
      leaving: String(leaving),
      progress: String(Math.max(0, (f ? epoch + f.t : vessels.clock) - play.system.systemTime)),
    })
    try {
      const result = await fetch('/system/save?' + params, {
        method: 'POST',
        headers: play.headers,
        keepalive: true,
        signal: leaving ? AbortSignal.timeout(2500) : undefined,
      })
      if (closed || step !== sequence) return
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
    } catch {
      if (!closed && !failed && step === sequence) notify('Connection lost · Retrying solar system sync')
      failed = true
    }
  }
  // Logout revokes the session before pagehide can send its usual last sample.
  document.addEventListener('submit', async (event) => {
    const form = event.target
    if (!(form instanceof HTMLFormElement) || form.getAttribute('action') !== '/logout') return
    event.preventDefault()
    if (closed) return
    await save()
    markLeaving()
    await sync(true)
    // Switching views while the save was pending can unmount the pilot menu.
    if (!form.isConnected) {
      form.hidden = true
      document.body.append(form)
    }
    form.submit()
  })
  document.addEventListener('click', async (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('dialog a[href="/systems"]')) return
    event.preventDefault()
    if (closed) return
    if (!(await save()) && !confirm('Your changes have not synced. Leave with only the local copy?')) return
    markLeaving()
    await sync(true)
    location.assign('/systems')
  })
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
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) visibility(true)
    else void sync(true)
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && closed) return location.replace('/')
    visibility(document.hidden)
  })
  pulse()
}
