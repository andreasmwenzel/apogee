import { WebSocketServer, type WebSocket } from 'ws'
import type { IncomingMessage } from 'node:http'
import type { UpgradeServer } from './fleet.ts'
import { pads } from '../src/cooperative/pads.ts'
import { roomKey } from '../src/cooperative/protocol.ts'
import { FlightRoom, type Member } from '../src/cooperative/room.ts'
import { Replication } from '../src/cooperative/replication.ts'
import { required } from '../src/required.ts'

class Channel {
  room = new FlightRoom()
  replication = new Replication(this.room)
  clients = new Map<Member, { socket: WebSocket; alive: boolean; received: number }>()
  afterStep?: () => void
  private slowFrames = 0
  step() {
    const start = performance.now()
    this.room.step(this.afterStep)
    // Shed acceleration locally before an overloaded room stalls all rooms.
    if (this.room.rate > 10 && performance.now() - start > 1000 / 60) {
      if (++this.slowFrames >= 2) {
        this.room.rate = 10
        this.room.reason = 'Server load · reduced warp to 10×'
        this.slowFrames = 0
      }
    } else this.slowFrames = 0
    this.replication.publish(
      (m) => {
        const client = this.clients.get(m)
        if (!client) return false
        client.received = 0
        return client.socket.bufferedAmount <= 262144
      },
      (m, msg) => required(this.clients.get(m)).socket.send(JSON.stringify(msg)),
    )
  }
}
export function serveCooperative(
  server: UpgradeServer,
  authorize: 'local' | ((req: IncomingMessage) => AbortSignal | undefined),
  failed?: (error: Error) => void,
  scenario?: (room: FlightRoom, pilot: Member, key: string) => () => void,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 })
  const rooms = new Map<string, Channel>()
  server.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/cooperative?')) return
    const key = req.url.slice('/cooperative?'.length)
    const signal = authorize === 'local' ? undefined : authorize(req)
    const origin = req.headers.origin
    if (
      !roomKey.test(key) ||
      !origin ||
      (origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host) ||
      (authorize !== 'local' && (!signal || signal.aborted)) ||
      sockets.clients.size >= (scenario ? 4 : 64) ||
      (scenario && rooms.has(key)) ||
      (rooms.get(key)?.clients.size ?? 0) >= pads.length
    ) {
      socket.destroy()
      return
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const channel = rooms.get(key) ?? new Channel()
      rooms.set(key, channel)
      if (!timer) {
        due = performance.now()
        timer = setInterval(tick, 5)
      }
      const m = channel.room.join()
      if (scenario) channel.afterStep = scenario(channel.room, m, key)
      const client = { socket: ws, alive: true, received: 0 }
      channel.clients.set(m, client)
      const close = () => ws.terminate()
      signal?.addEventListener('abort', close, { once: true })
      ws.on('error', close)
      ws.on('pong', () => {
        client.alive = true
      })
      ws.on('close', () => {
        signal?.removeEventListener('abort', close)
        channel.clients.delete(m)
        channel.room.leave(m.id)
        if (!channel.clients.size && rooms.get(key) === channel) rooms.delete(key)
      })
      ws.on('message', (data, binary) => {
        if (binary || !Buffer.isBuffer(data) || ++client.received > 64) {
          ws.close(1008)
          return
        }
        try {
          channel.room.input(m, JSON.parse(data.toString()))
        } catch {
          ws.close(1008)
        }
      })
    })
  })
  let due = 0
  let timer: ReturnType<typeof setInterval> | undefined
  function tick() {
    if (!rooms.size) {
      clearInterval(timer)
      timer = undefined
      return
    }
    const now = performance.now()
    if (now - due > 100) {
      due = now
      for (const channel of rooms.values()) {
        channel.room.rate = 1
        channel.room.reason = 'Server behind'
      }
    }
    while (due <= now) {
      for (const [key, channel] of rooms) {
        try {
          channel.step()
        } catch (error) {
          rooms.delete(key)
          for (const m of channel.clients.values()) m.socket.terminate()
          if (failed && error instanceof Error) failed(error)
          else console.error('Shared flight stopped after a simulation error')
        }
      }
      due += 1000 / 60
    }
  }
  const heartbeat = setInterval(() => {
    for (const r of rooms.values())
      for (const m of r.clients.values()) {
        if (!m.alive) m.socket.terminate()
        else {
          m.alive = false
          m.socket.ping()
        }
      }
  }, 15000)
  server.once('close', () => {
    clearInterval(timer)
    clearInterval(heartbeat)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  })
}
