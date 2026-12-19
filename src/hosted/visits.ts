import { ConvexClient, ConvexHttpClient } from 'convex/browser'
import type { FunctionReturnType } from 'convex/server'
import {
  chat,
  type Friends,
  type FriendAction,
  findFriend,
  friendList,
  manageFriend,
  allowRequests,
  inbox,
  answer,
  resolveVisit,
  decision,
  requestVisit,
} from './api.ts'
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
export async function visit(system: string, show: (text: string, failed?: boolean) => void) {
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
  const result = await (await connect()).mutation(requestVisit, { system, travel: true })
  if (!result) return
  const ticket = result.ticket
  const live = subscribe(url, { 'X-Apogee-View': view })
  if (!result.shared) {
    show('Joining…')
    const accepted = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish(false), 600000)
      function finish(ok: boolean) {
        clearTimeout(timer)
        stop()
        resolve(ok)
      }
      const stop = live.onUpdate(
        decision,
        { ticket },
        (status) => {
          if (status === 'joining') show('Joining…')
          if (status === 'failed') show('Could not join. The owner can retry, or you can ask again.', true)
          if (status === 'closed' || status === 'accepted') {
            finish(status === 'accepted')
          }
        },
        () => show('Reconnecting…'),
      )
    })
    if (!accepted) {
      void live.close()
      return
    }
  }
  return { ticket, messaging: { client: live, chat, system } }
}

function subscribe(url: string, headers: Record<string, string>) {
  const client = new ConvexClient(url, { expectAuth: true })
  client.setAuth(async () => {
    const response = await fetch('/token', { method: 'POST', headers, signal: AbortSignal.timeout(8000) })
    return response.ok ? response.text() : null
  })
  return client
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
  let enabled = !!system.allowRequests
  let friends: Friends | undefined
  const live = subscribe(play.url, play.headers)
  let requests: Requests = []
  let busy = false
  live.onUpdate(
    friendList,
    {},
    (roster) => {
      friends = roster ?? undefined
      paint()
    },
    () => notify('Friends unavailable'),
  )
  function invitedGuest() {
    if (!enabled || busy || document.hidden) return
    const invitation = requests.find((r) => r.invited && !r.failed && !r.attempt && r.expires > Date.now())
    if (invitation) void controls().respond(invitation, true)
  }
  if (!system.shared)
    live.onUpdate(
      inbox,
      { run },
      (next) => {
        requests = next
        paint()
        invitedGuest()
      },
      () => notify('Join requests unavailable'),
    )
  window.setInterval(() => {
    requests = requests.filter((r) => r.expires > Date.now())
    invitedGuest()
    paint()
  }, 5000)
  async function change(update: () => Promise<void>) {
    if (busy) return
    busy = true
    paint()
    try {
      await update()
    } catch {
      notify('Connection lost · Check Friends and retry')
    } finally {
      busy = false
      paint()
    }
  }
  const controls = () => ({
    messaging: { client: live, chat, system: system.id },
    busy,
    shared: !!system.shared,
    enabled,
    friends,
    run,
    ask: async (id: string) => !!(await live.mutation(requestVisit, { system: id })),
    lookup: (code: string) => live.query(findFriend, { code }),
    manage: (action: FriendAction) => live.mutation(manageFriend, { action }),
    requests,
    toggle: () =>
      change(async () => {
        enabled = await (await client()).mutation(allowRequests, { run, enabled: !enabled })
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
        notify('Could not transfer flight · Retry in Friends')
      }),
  })
  return controls
}
export type Visits = ReturnType<ReturnType<typeof visits>>
