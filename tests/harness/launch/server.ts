import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { createServer } from 'vite'
import { WebSocketServer, type WebSocket } from 'ws'
import { required } from '../../../src/required.ts'
import { localServerURL } from '../../browser-helpers.ts'
import { Mission, apply, pilot } from '../../../src/cooperative/model.ts'
import { Feed, packet, isCommand } from '../../../src/cooperative/wire.ts'

// One loopback-only, disposable mission per process. No hosted routes or saves.
export async function lab(port = 0) {
  const vite = await createServer({
    configFile: false,
    plugins: [svelte({ configFile: false })],
    server: { host: '127.0.0.1', port, strictPort: true, open: false },
    logLevel: 'error',
  })
  await vite.listen()
  const http = required(vite.httpServer)
  const origin = localServerURL(http)
  const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const room = new Mission()
  const peers = new Map<WebSocket, { id: number; dirty: boolean; received: number; feed: Feed }>()
  let run = 0,
    frame = 0
  const host = () => peers.values().next().value?.id ?? 0
  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (req.url !== '/launch-lab') return
    if (req.headers.origin !== origin || req.headers.host !== new URL(origin).host || peers.size >= 8) {
      socket.destroy()
      return
    }
    ws.handleUpgrade(req, socket, head, (client) => {
      const id = required([1, 2, 3, 4, 5, 6, 7, 8].find((i) => !room.pilots.has(i)))
      const peer = { feed: new Feed(), id, dirty: true, received: 0 }
      peers.set(client, peer)
      const p = pilot(id)
      if (room.running) p.f.end = 'Waiting for restart'
      room.pilots.set(id, p)
      client.on('error', () => client.terminate())
      client.on('close', () => {
        peers.delete(client)
        room.pilots.delete(id)
        if (!peers.size) {
          room.running = false
          run = 0
          room.tick = 0
          room.rate = 1
          room.reason = ''
          room.options = {}
        }
      })
      client.on('message', (data, binary) => {
        if (!Buffer.isBuffer(data) || binary || ++peer.received > 32) {
          client.close(1008)
          return
        }
        try {
          const msg: unknown = JSON.parse(data.toString())
          if (!isCommand(msg) || msg.run !== run) return
          const current = required(room.pilots.get(id))
          if (msg.kind === 'reset' && host() === id) {
            room.reset(msg.orbit, msg.disabled)
            run++
            for (const item of peers.values()) item.dirty = true
          } else if (msg.kind === 'rate' && host() === id) {
            room.rate = msg.value
            room.reason = ''
          } else if (room.running && msg.kind === 'input' && msg.input) {
            apply(current, msg.input)
            peer.dirty = true
          } else if (room.running && msg.kind === 'pause') {
            current.pauseAt = msg.enabled ? room.tick / 60 + 30 : undefined
          }
        } catch {
          client.close(1008)
        }
      })
    })
  })
  let due = performance.now()
  let lastRate = room.rate
  const timer = setInterval(() => {
    const now = performance.now()
    if (now - due > 100) {
      due = now
      room.rate = 1
      room.reason = 'Server behind'
    }
    while (due <= now) {
      room.frame()
      due += 1000 / 60
      frame++
      // At 10× the usual 100 ms between publications would consume a
      // simulated second, twice the prediction window even on loopback.
      const changedRate = lastRate !== room.rate
      if (!changedRate && frame % (room.rate > 4 ? 2 : 6)) continue
      lastRate = room.rate
      for (const [client, p] of peers) {
        p.received = 0
        if (client.bufferedAmount > 65536) {
          p.dirty = true
          continue
        }
        const msg = packet(
          room,
          required(room.pilots.get(p.id)),
          host(),
          run,
          changedRate || p.dirty || frame % 60 === 0,
        )
        p.feed.thin(msg)
        client.send(JSON.stringify(msg))
        p.dirty = false
      }
    }
  }, 5)
  return {
    url: origin + '/tests/harness/launch/',
    room,
    async close() {
      clearInterval(timer)
      for (const client of peers.keys()) client.terminate()
      ws.close()
      await vite.close()
    },
  }
}
if (import.meta.main) console.log((await lab(4789)).url)
