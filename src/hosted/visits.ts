import { ConvexHttpClient } from 'convex/browser'
import type { FunctionReturnType } from 'convex/server'
import { allowRequests, inbox, answer, resolveVisit, decision, requestVisit } from './api.ts'
import type { openPlay } from './play.ts'

type Play = NonNullable<Awaited<ReturnType<typeof openPlay>>>
type Requests = FunctionReturnType<typeof inbox>
type Request = Requests[number]
async function auth(url: string, headers: Record<string, string>) {
  const response = await fetch('/token', { method: 'POST', headers, signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw Error('Session ended')
  const client = new ConvexHttpClient(url)
  client.setAuth(await response.text())
  return client
}
export async function visit(invite: string, show: (text: string, failed?: boolean) => void) {
  const session: unknown = await (await fetch('/session')).json()
  if (
    !session ||
    typeof session !== 'object' ||
    !('url' in session) ||
    typeof session.url !== 'string' ||
    !('view' in session) ||
    typeof session.view !== 'string'
  )
    return
  const { url, view } = session
  const connect = () => auth(url, { 'X-Apogee-View': view })
  const result = await (await connect()).mutation(requestVisit, { invite })
  if (!result) return
  if (result.shared) return invite
  const ticket = result.ticket
  show('Waiting for the owner to accept your join request…')
  for (let attempt = 0; attempt < 120; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const status = await connect()
      .then((c) => c.query(decision, { ticket }))
      .catch(() => null)
    if (!status) {
      show('Reconnecting…')
      continue
    }
    if (status === 'joining') show('Joining…')
    if (status === 'failed') show('Could not join. The owner can retry, or you can ask again.', true)
    if (status === 'closed') return
    if (status === 'accepted') return ticket
  }
}
export function visits(
  play: Play,
  transfer: (ticket: string, attempt: string) => Promise<WebSocket>,
  activate: (ws?: WebSocket) => void,
  cancel: () => void,
  paint: () => void,
  notify: (message: string) => void,
) {
  const { run, system } = play
  const client = () => auth(play.url, play.headers)
  let invite = system.invite
  let requests: Requests = []
  let busy = false
  async function poll() {
    if (!invite || system.shared || document.hidden || busy) return
    const key = invite
    const next = await (await client()).query(inbox, { run })
    if (key !== invite || busy) return
    for (const row of next)
      if (!requests.some((r) => r.id === row.id && (!r.failed || row.failed)))
        notify(row.name + ' wants to join · Open Multiplayer')
    requests = next
    paint()
  }
  if (!system.shared) {
    const refresh = () => void poll().catch(() => {})
    window.setInterval(refresh, 2500)
    refresh()
  }
  async function change(update: () => Promise<void>) {
    if (busy) return
    busy = true
    paint()
    try {
      await update()
    } catch {
      notify('Connection lost · Check Multiplayer and retry')
    } finally {
      busy = false
      paint()
    }
  }
  return () => ({
    busy,
    shared: !!system.shared,
    invite,
    requests,
    toggle: () =>
      change(async () => {
        invite = (await (await client()).mutation(allowRequests, { run, enabled: !invite })) ?? undefined
        requests = []
      }),
    respond: ({ id: ticket }: Request, accept: boolean) =>
      change(async () => {
        if (!accept || system.host) {
          if (!(await (await client()).mutation(answer, { run, ticket, accept })))
            notify('Request unavailable')
          requests = requests.filter((row) => row.id !== ticket)
          return
        }
        for (let i = 0; i < 4; i++) {
          const attempt = crypto.randomUUID()
          if (!(await (await client()).mutation(answer, { run, ticket, accept, attempt }))) return
          try {
            const ws = await transfer(ticket, attempt)
            requests = requests.filter((row) => row.id !== ticket)
            activate(ws)
            return
          } catch {
            // Never retry an ambiguous cutover until the same transaction
            // has either confirmed the writer or fenced the old attempt.
            const resolve = async () =>
              (await client()).mutation(resolveVisit, { run, ticket, attempt, failed: i === 3 })
            let result = await resolve().catch(() => null)
            while (!result) {
              notify('Checking who controls the flight…')
              await new Promise((done) => setTimeout(done, 1500))
              result = await resolve().catch(() => null)
            }
            if (result.server) {
              activate()
              return
            }
            cancel()
            if (i < 3) await new Promise((done) => setTimeout(done, 300 * (i + 1)))
          }
        }
        requests = requests.map((r) => (r.id === ticket ? { ...r, failed: true } : r))
        notify('Could not transfer flight · Retry in Multiplayer')
      }),
  })
}
export type Visits = ReturnType<ReturnType<typeof visits>>
