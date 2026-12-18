import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { createServer } from 'vite'
import { WebSocketServer, type WebSocket } from 'ws'
import { required } from '../../../src/required.ts'
import { localServerURL } from '../../browser-helpers.ts'
import { FlightRoom, type Member } from '../../../src/cooperative/room.ts'
import { Replication } from '../../../src/cooperative/replication.ts'
import { allowed } from '../../../src/cooperative/protocol.ts'
import { record } from '../../../src/validation.ts'
import { restart, switches } from './mission.ts'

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
  const room = new FlightRoom()
  const replication = new Replication(room)
  const peers = new Map<Member, { client: WebSocket; received: number }>()
  let run = 0
  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (req.url !== '/launch-lab') return
    if (req.headers.origin !== origin || req.headers.host !== new URL(origin).host || peers.size >= 8) {
      socket.destroy()
      return
    }
    ws.handleUpgrade(req, socket, head, (client) => {
      const member = room.join()
      const peer = { client, received: 0 }
      peers.set(member, peer)
      client.on('error', () => client.terminate())
      client.on('close', () => {
        peers.delete(member)
        room.leave(member.id)
        if (!peers.size) {
          run = room.tick = 0
          room.rate = 1
          room.reason = ''
          room.experiment = undefined
        }
      })
      client.on('message', (data, binary) => {
        if (!Buffer.isBuffer(data) || binary || ++peer.received > 32) {
          client.close(1008)
          return
        }
        try {
          const msg: unknown = JSON.parse(data.toString())
          if (!record(msg) || msg.run !== run) return
          if (
            msg.kind === 'reset' &&
            member.id === room.host &&
            typeof msg.orbit === 'boolean' &&
            Array.isArray(msg.disabled)
          ) {
            const disabled: unknown[] = msg.disabled
            if (!disabled.every((k) => switches.some((key) => key === k))) return
            restart(
              room,
              msg.orbit,
              switches.filter((k) => disabled.includes(k)),
            )
            run++
          } else if (run && member.session.state.f) {
            if (msg.kind === 'pause' && typeof msg.enabled === 'boolean')
              member.pauseAt = msg.enabled ? room.tick / 60 + 30 : undefined
            else if (
              record(msg.command) &&
              (msg.command.type === 'rate' || (allowed(msg.command) && msg.command.type !== 'launch'))
            )
              room.input(member, msg)
          }
        } catch {
          client.close(1008)
        }
      })
    })
  })
  let due = performance.now()

  const timer = setInterval(() => {
    const now = performance.now()
    if (now - due > 100) {
      due = now
      room.rate = 1
      room.reason = 'Server behind'
    }
    while (due <= now) {
      if (run) room.step()
      due += 1000 / 60
      replication.publish(
        (m) => {
          const p = required(peers.get(m))
          p.received = 0
          return p.client.bufferedAmount <= 65536
        },
        (m, msg) =>
          required(peers.get(m)).client.send(
            JSON.stringify({ ...msg, run, options: room.experiment ?? {}, pauseAt: m.pauseAt }),
          ),
      )
    }
  }, 5)
  return {
    url: origin + '/tests/harness/launch/',
    room,
    async close() {
      clearInterval(timer)
      for (const { client } of peers.values()) client.terminate()
      ws.close()
      await vite.close()
    },
  }
}
if (import.meta.main) console.log((await lab(4789)).url)
