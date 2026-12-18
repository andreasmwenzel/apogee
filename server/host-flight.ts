import { WebSocketServer, type WebSocket } from 'ws'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference, type ApiFromModules } from 'convex/server'
import type * as rooms from '../convex/rooms.ts'
import type { IncomingMessage } from 'node:http'
import { HostFlight, type HostSave } from '../src/cooperative/host.ts'
import { record, finite, integer, list } from '../src/validation.ts'
import { isCheckpoint } from '../src/flight/checkpoint.ts'
import type { UpgradeServer } from './fleet.ts'
import { connection } from './convex.ts'
import { current } from '../src/hosted/api.ts'
import type { Identity } from './identity.ts'

type Api = ApiFromModules<{ rooms: typeof rooms }>['rooms']
const acquire: Api['acquire'] = makeFunctionReference('rooms:acquire')
const renew: Api['renew'] = makeFunctionReference('rooms:renew')
const upload: Api['upload'] = makeFunctionReference('rooms:upload')
const save: Api['save'] = makeFunctionReference('rooms:save')
type Login = {
  identity: Identity
  close: AbortController
  play?: { run: string; system: { id: string; host?: boolean } }
}
function validFrame(frame: unknown) {
  return (
    record(frame) &&
    integer(frame.tick) &&
    integer(frame.next) &&
    integer(frame.controlled) &&
    list(frame.contacts) &&
    list(frame.debris) &&
    list(frame.seats) &&
    frame.seats.every(
      (s) =>
        record(s) &&
        typeof s.pilot === 'string' &&
        typeof s.name === 'string' &&
        typeof s.ship === 'string' &&
        integer(s.vessel) &&
        isCheckpoint(s.checkpoint),
    )
  )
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

async function open(url: string, login: Login, id: string, secret: string) {
  const run = login.play?.run
  if (!run || !login.play?.system.host || login.play.system.id !== id) throw Error('No host session')
  const credentials = { id, secret, writer: crypto.randomUUID() }
  const c = new ConvexHttpClient(url)
  const opened = await connection(url, login.identity).mutation(acquire, { ...credentials, run })
  const auth = { ...credentials, generation: opened.generation }
  let revision = opened.revision
  const initial: unknown = opened.json ? JSON.parse(opened.json) : undefined
  if (initial !== undefined && !valid(initial)) throw Error('Damaged room')
  let receipt: { file: string; operation: string; time: number; rewind: boolean } | undefined
  async function commit() {
    if (!receipt) return
    revision = await c.mutation(save, { ...auth, ...receipt, base: revision })
    receipt = undefined
  }
  const flight = new HostFlight(
    id,
    opened.epoch,
    async (data, rewind) => {
      await commit()
      const target = await c.mutation(upload, auth)
      const response = await fetch(target, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw Error('Room save failed')
      const result: unknown = await response.json()
      if (!record(result) || typeof result.storageId !== 'string') throw Error('Invalid receipt')
      receipt = {
        file: result.storageId,
        operation: crypto.randomUUID(),
        time: data.epoch + data.current.tick / 60,
        rewind,
      }
      await commit()
    },
    initial,
    opened.career,
  )
  const connectionState: { owner?: WebSocket } = {}
  return {
    flight,
    run,
    renew: (release = false, activeRun = run) => c.mutation(renew, { ...auth, run: activeRun, release }),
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
        } catch {
          close(room)
        }
      }
    }
  }, 8)
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate()
      else {
        alive.delete(ws)
        ws.ping()
      }
    }
    for (const [id, room] of active) {
      if (!room.flight.size && room.flight.saved) {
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
          if (room.deadline <= performance.now()) {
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
    const invite = params.get('invite')
    const owner = !!id
    const accept = async () => {
      const pilot = await connection(url, login.identity).query(current, {})
      if (!pilot || login.close.signal.aborted) throw Error('Access ended')
      let channel = id ? active.get(id) : [...active.values()].find((r) => r.flight.invite === invite)
      if (id && !channel) {
        if (opening.has(id)) throw Error('Opening room')
        opening.add(id)
        try {
          channel = await open(url, login, id, secret)
          active.set(id, channel)
        } finally {
          opening.delete(id)
        }
      }
      const room = channel
      if (!room || login.close.signal.aborted) throw Error('Closed room')
      if (owner) {
        if (login.play?.system.id !== id || !login.play.system.host) throw Error('Host unavailable')
        const run = login.play.run
        if (!(await room.renew(false, run))) throw Error('Expired run')
        const previous = room.owner
        if (previous) {
          const closed = new Promise<void>((resolve) => previous.once('close', () => resolve()))
          previous.terminate()
          await closed
        }
        if (login.close.signal.aborted || login.play.run !== run) throw Error('Login closed')
        room.run = run
      } else if (room.flight.paused) throw Error('Wait for host')
      sockets.handleUpgrade(req, socket, head, (ws) => {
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
          )
          if (owner) room.owner = ws
          members.set(ws, room)
          alive.add(ws)
          const end = () => ws.terminate()
          login.close.signal.addEventListener('abort', end, { once: true })
          ws.on('pong', () => alive.add(ws))
          ws.on('close', () => {
            members.delete(ws)
            if (room.owner === ws) room.owner = undefined
            login.close.signal.removeEventListener('abort', end)
            void peer.disconnect()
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
              peer.input(JSON.parse(data.toString()))
            } catch {
              ws.terminate()
            }
          })
        } catch {
          ws.terminate()
        }
      })
    }
    void accept().catch(() => socket.destroy())
  })
}
