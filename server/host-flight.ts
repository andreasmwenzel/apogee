import { ReturnTrial, verify, type Transition } from './changeover.ts'
import { WebSocketServer, type WebSocket } from 'ws'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference, type ApiFromModules } from 'convex/server'
import { beginVisit, endVisit } from '../src/cooperative/handoff.ts'
import { advanceEmpty } from '../src/cooperative/away.ts'
import type * as visits from '../convex/visits.ts'
import type * as rooms from '../convex/rooms.ts'
import type { IncomingMessage } from 'node:http'
import { validFrame, HostFlight, type HostSave } from '../src/cooperative/host.ts'
import { record, finite, list } from '../src/validation.ts'
import type { UpgradeServer } from './fleet.ts'
import { connection } from './convex.ts'
import { isAdmin } from '../src/hosted/access.ts'
import { current } from '../src/hosted/api.ts'
import type { Identity } from './identity.ts'

type Api = ApiFromModules<{ rooms: typeof rooms }>['rooms']
const destination: ApiFromModules<{ visits: typeof visits }>['visits']['destination'] =
  makeFunctionReference('visits:destination')
const finish: Api['finish'] = makeFunctionReference('rooms:finish')
const acquire: Api['acquire'] = makeFunctionReference('rooms:acquire')
const renew: Api['renew'] = makeFunctionReference('rooms:renew')
const upload: Api['upload'] = makeFunctionReference('rooms:upload')
const save: Api['save'] = makeFunctionReference('rooms:save')
type Login = {
  identity: Identity
  close: AbortController
  play?: { run: string; system: { id: string; host?: boolean } }
}
function valid(value: unknown): value is HostSave {
  return (
    record(value) &&
    value.format === 1 &&
    record(value.model) &&
    finite(value.epoch) &&
    validFrame(value.current) &&
    list(value.targets) &&
    value.targets.every((t) => record(t) && typeof t.id === 'string' && validFrame(t.frame)) &&
    list(value.history) &&
    value.history.every((item) => typeof item === 'string')
  )
}

async function open(
  url: string,
  login: Login,
  id: string,
  secret: string,
  guest = false,
  transition?: Transition,
) {
  const run = guest ? '' : (login.play?.run ?? '')
  if (!guest && (!run || login.play?.system.id !== id)) throw Error('No host session')
  const credentials = { id, secret, writer: crypto.randomUUID() }
  const c = new ConvexHttpClient(url)
  const opened = await connection(url, login.identity).mutation(acquire, {
    ...credentials,
    run,
    guest,
    transition,
  })
  const auth = { ...credentials, generation: opened.generation }
  // Publish only authenticated, connected sessions. A heartbeat repairs a missed update.
  const sessions = new Map<WebSocket, { pilot: string; session: string }>()
  let sequence = 0
  const renewRoom = async (release = false, activeRun = run) => {
    const published = new Map(sessions)
    const result = await c.mutation(renew, {
      ...auth,
      run: activeRun,
      release,
      crew: { sequence: ++sequence, members: [...published.values()] },
    })
    if (typeof result === 'boolean') return result
    for (const [ws, member] of published) if (result.removed.includes(member.session)) ws.terminate()
    return result.current
  }
  let revision = opened.revision
  const initial: unknown = opened.personal
    ? beginVisit(id, opened.owner, opened.ownerName, opened.personal, opened.developerMode)
    : opened.json
      ? JSON.parse(opened.json)
      : undefined
  if (initial !== undefined && !valid(initial)) throw Error('Damaged room')
  let receipt: { file: string; operation: string; time: number; rewind: boolean } | undefined
  async function commit() {
    if (!receipt) return
    revision = await c.mutation(save, { ...auth, ...receipt, base: revision })
    receipt = undefined
  }
  async function store(data: unknown, initialUrl?: string) {
    const target = initialUrl ?? (await c.mutation(upload, auth))
    const response = await fetch(target, {
      method: 'POST',
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw Error('Room save failed')
    const result: unknown = await response.json()
    if (!record(result) || typeof result.storageId !== 'string') throw Error('Invalid receipt')
    return result.storageId
  }
  const flight = new HostFlight(
    id,
    opened.epoch,
    async (data, rewind) => {
      await commit()
      receipt = {
        file: await store(data),
        operation: crypto.randomUUID(),
        time: data.epoch + data.current.tick / 60,
        rewind,
      }
      await commit()
    },
    initial,
    opened.career,
    opened.shared,
    opened.developerMode,
  )
  if (opened.shared) {
    flight.reserveOwner(opened.owner, opened.ownerName)
    advanceEmpty(flight.room, opened.elapsed)
  }
  const connectionState: {
    owner?: WebSocket
    emptySince?: number
    trial?: ReturnTrial
    deferred?: { at: number; apply: () => void }[]
  } = {}
  return {
    flight,
    run,
    aloneSince: performance.now(),
    get committed() {
      return revision > opened.revision
    },
    async promote(socket: WebSocket) {
      if (!transition || !opened.upload || login.close.signal.aborted) throw Error('Missing transfer')
      const data = flight.snapshot()
      const file = await store(data, opened.upload)
      if (socket.readyState !== socket.OPEN || login.close.signal.aborted) throw Error('Transfer closed')
      revision = await c.mutation(save, {
        ...auth,
        base: revision,
        operation: crypto.randomUUID(),
        file,
        time: data.epoch + data.current.tick / 60,
        rewind: false,
        transfer: { run, change: transition },
      })
    },
    async release() {
      flight.returning = true
      try {
        const files = await Promise.all(endVisit(flight.snapshot()).map((item) => store(item)))
        if (await c.mutation(finish, { ...auth, base: revision, files })) return true
      } catch {
        // A lost finish reply is ambiguous. Fence late commits by replacing
        // the writer before accepting another authoritative command.
        const replaceWriter = crypto.randomUUID()
        await c.mutation(renew, { ...auth, replaceWriter })
        auth.writer = replaceWriter
        flight.room.reason = 'Return to browser pending · Retrying'
      }
      flight.returning = false
      return false
    },
    renew: renewRoom,
    admitting: false,
    presence(ws: WebSocket, member?: { pilot: string; session: string }) {
      if (member) sessions.set(ws, member)
      else sessions.delete(ws)
      void renewRoom().catch(() => {})
    },
    deadline: performance.now() + 25000,
    ...connectionState,
  }
}

export function hostFlights(
  server: UpgradeServer,
  url: string,
  secret: string,
  loginFor: (req: IncomingMessage) => Login | undefined,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 })
  type Room = Awaited<ReturnType<typeof open>>
  const active = new Map<string, Room>()
  const opening = new Set<string>()
  const alive = new WeakSet<WebSocket>()
  const members = new Map<WebSocket, Room>()
  function close(room: Room) {
    for (const [ws, r] of members) if (room === r) ws.terminate()
  }
  let next = performance.now()
  const tick = setInterval(() => {
    const now = performance.now()
    next = Math.max(next, now - 100)
    while (next <= now) {
      next += 1000 / 60
      for (const room of active.values()) {
        if (room.deadline <= performance.now()) {
          close(room)
          continue
        }
        try {
          room.flight.step()
          if (
            !room.admitting &&
            !room.trial &&
            room.owner &&
            room.flight.canReturn &&
            now - room.aloneSince > 3000
          ) {
            room.trial = new ReturnTrial(room.owner, room.flight)
          }
          const result = room.trial?.step()
          if (result) {
            room.trial = undefined
            room.aloneSince = now
            if (result === 'commit') {
              room.deferred = []
              const start = performance.now()
              void room
                .release()
                .then((done) => {
                  if (!done) {
                    room.owner?.send(JSON.stringify({ cancelReturn: true }))
                    let tick = 0
                    const advance = (at: number) => {
                      while (tick < Math.floor((at - start) * 0.06) && !room.flight.paused) {
                        room.flight.step()
                        tick++
                      }
                    }
                    for (const { at, apply } of room.deferred ?? []) {
                      advance(at)
                      apply()
                    }
                    advance(performance.now())
                    room.deferred = undefined
                    if (!room.flight.size) void room.flight.save()
                    return
                  }
                  if (active.get(room.flight.system) === room) active.delete(room.flight.system)
                  room.owner?.close(4001, 'Resume Personal system')
                })
                .catch(() => {
                  // Ownership cannot be established. Re-open from Convex.
                  if (active.get(room.flight.system) === room) active.delete(room.flight.system)
                  close(room)
                })
            }
          }
        } catch {
          close(room)
        }
      }
    }
  }, 8)
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!members.has(ws)) continue
      if (!alive.has(ws)) ws.terminate()
      else {
        alive.delete(ws)
        ws.ping()
      }
    }
    for (const [id, room] of active) {
      if (!room.admitting && !room.flight.returning && !room.flight.size && room.flight.saved) {
        active.delete(id)
        void room.renew(true).catch(() => {})
        continue
      }
      const deadline = performance.now() + 25000
      const run = room.run
      void room
        .renew(false, run)
        .then((current) => {
          room.deadline = deadline
          if (!current && room.run === run) room.owner?.terminate()
        })
        .catch(() => {
          if (active.get(id) === room && room.deadline <= performance.now()) {
            close(room)
            active.delete(id)
          }
        })
    }
  }, 5000)
  server.once('close', () => {
    clearInterval(tick)
    clearInterval(heartbeat)
    for (const ws of sockets.clients) ws.terminate()
  })
  server.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/host-flight?')) return
    const login = loginFor(req)
    if (!login || sockets.clients.size >= 64) return socket.destroy()
    const params = new URLSearchParams(req.url.slice('/host-flight?'.length))
    const id = params.get('system')
    const ticket = params.get('ticket')
    const owner = !!id
    function attach(
      ws: WebSocket,
      room: Room,
      pilot: { id: string; displayName: string; role: 'admin' | 'player' },
    ) {
      if (!login || login.close.signal.aborted || ws.readyState !== ws.OPEN) return ws.terminate()
      ws.on('error', () => ws.terminate())
      try {
        const peer = room.flight.connect(
          pilot.id,
          pilot.displayName,
          owner,
          (msg) => {
            if (ws.bufferedAmount > 524288) ws.terminate()
            else if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
          },
          () => ws.close(4000, 'Safe to leave'),
          isAdmin(pilot),
        )
        if (owner) room.owner = ws
        members.set(ws, room)
        room.presence(ws, { pilot: pilot.id, session: login.identity.sessionId })
        alive.add(ws)
        const end = () => ws.terminate()
        login.close.signal.addEventListener('abort', end, { once: true })
        ws.on('pong', () => alive.add(ws))
        ws.on('close', () => {
          members.delete(ws)
          if (active.get(room.flight.system) === room) room.presence(ws)
          if (room.owner === ws) room.owner = undefined
          login.close.signal.removeEventListener('abort', end)
          void peer.disconnect()
          if (room.flight.size === 1) room.aloneSince = performance.now()
          if (!room.flight.size) room.emptySince = performance.now()
        })
        let count = 0,
          start = performance.now()
        ws.on('message', (data, binary) => {
          if (performance.now() - start > 1000) {
            start = performance.now()
            count = 0
          }
          if (binary || !Buffer.isBuffer(data) || ++count > 240) return ws.terminate()
          try {
            const message: unknown = JSON.parse(data.toString())
            if (owner) room.trial?.message(message)
            if (room.deferred) {
              if (room.deferred.length > 512) return ws.terminate()
              room.deferred.push({ at: performance.now(), apply: () => peer.input(message) })
            } else peer.input(message)
          } catch {
            ws.terminate()
          }
        })
      } catch {
        ws.terminate()
      }
    }
    const accept = async () => {
      const pilot = await connection(url, login.identity).query(current, {})
      if (!pilot || login.close.signal.aborted) throw Error('Access ended')
      if (id && params.has('prepare')) {
        if (login.play?.system.id !== id || !login.play.run || opening.has(id) || active.has(id))
          throw Error('Busy')
        sockets.handleUpgrade(req, socket, head, (ws) => {
          ws.on('error', () => ws.terminate())
          opening.add(id)
          let staged: Room | undefined
          void verify(ws, async (change) => {
            staged = await open(url, login, id, secret, undefined, change)
            return staged
          })
            .then((room) => {
              active.set(id, room)
              attach(ws, room, pilot)
            })
            .catch(async () => {
              // If the commit won but the client missed the reply, allow a
              // fresh owner connection to recover the confirmed revision.
              if (staged?.committed) await staged.renew(true).catch(() => {})
              ws.close(4010, 'Transfer unavailable')
            })
            .finally(() => opening.delete(id))
        })
        return
      }
      const visit =
        !owner && ticket
          ? await connection(url, login.identity).mutation(destination, { secret, ticket, inspect: true })
          : null
      const key = id || visit?.id
      if (!key) throw Error('No invitation')
      let channel = active.get(key)
      // A Personal approval is consumed once. The owner may still be opening the saved fleet.
      for (
        let n = 0;
        n < 100 && (opening.has(key) || (visit && !visit.shared && (!channel || channel.flight.paused)));
        n++
      ) {
        if (socket.destroyed || login.close.signal.aborted) throw Error('Login closed')
        await new Promise((resolve) => setTimeout(resolve, 150))
        channel = active.get(key)
      }
      if (!channel && (owner || visit?.shared)) {
        if (opening.has(key)) throw Error('Opening room')
        opening.add(key)
        try {
          channel = await open(url, login, key, secret, !!visit?.shared)
          active.set(key, channel)
        } finally {
          opening.delete(key)
        }
      }
      const room = channel
      if (!room || login.close.signal.aborted) throw Error('Closed room')
      if (owner) {
        if (login.play?.system.id !== id) throw Error('Host unavailable')
        const run = login.play.run
        const previous = room.owner
        if (
          !(await room.renew(false, run)) ||
          room.owner !== previous ||
          login.play.run !== run ||
          active.get(key) !== room
        )
          throw Error('Expired run')
        if (previous) {
          const closed = new Promise<void>((resolve) => previous.once('close', () => resolve()))
          previous.terminate()
          await closed
        }
        if (login.close.signal.aborted || login.play.run !== run || room.owner || active.get(key) !== room)
          throw Error('Login closed')
        room.run = run
      } else if (!room.flight.shared && room.flight.paused) throw Error('Wait for host')
      if (room.flight.returning || (visit && room.flight.shared !== visit.shared)) throw Error('Closed room')
      if (visit && ticket) {
        if (room.admitting || !room.flight.canSeat(pilot.id)) throw Error('Seat unavailable')
        room.trial = undefined
        room.admitting = true
        try {
          const admitted = await connection(url, login.identity).mutation(destination, { secret, ticket })
          if (admitted?.id !== key || active.get(key) !== room || login.close.signal.aborted)
            throw Error('Visit unavailable')
        } finally {
          room.admitting = false
        }
      }
      if (room.flight.shared && room.emptySince !== undefined) {
        advanceEmpty(room.flight.room, (performance.now() - room.emptySince) / 1000)
        room.emptySince = undefined
      }
      sockets.handleUpgrade(req, socket, head, (ws) => attach(ws, room, pilot))
    }
    void accept().catch(() => socket.destroy())
  })
}
