import { expect, test, vi } from 'vitest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { FlightRoom } from '../src/cooperative/room.ts'
import { serveCooperative } from '../server/cooperative.ts'
import { design } from '../src/vehicle/parts.ts'
import { isUpdate, type Update } from '../src/cooperative/protocol.ts'

async function until(socket: WebSocket, ready: (msg: Update) => boolean) {
  for (;;) {
    const data: unknown = (await once(socket, 'message', { signal: AbortSignal.timeout(2000) }))[0]
    if (!Buffer.isBuffer(data)) throw new Error('Expected text packet')
    const msg: unknown = JSON.parse(data.toString())
    if (!isUpdate(msg)) throw new Error('Malformed server update')
    if (ready(msg)) return msg
  }
}

test('eight authenticated pilots launch, transfer control and disconnect when access ends', async ({
  onTestFinished,
}) => {
  const server = createServer()
  const access = new AbortController()
  serveCooperative(server, (req) => (req.headers.cookie === 'member' ? access.signal : undefined))
  server.listen(0, 'localhost')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  const host = 'localhost:' + address.port
  const origin = 'http://' + host
  const connect = (cookie = 'member', site = origin) =>
    new WebSocket('ws://' + host + '/cooperative?' + 'a'.repeat(32), { origin: site, headers: { cookie } })
  onTestFinished(() => {
    access.abort()
    server.close()
  })
  await expect(once(connect('guest'), 'open')).rejects.toThrow()
  await expect(once(connect('member', 'https://example.org'), 'open')).rejects.toThrow()
  const pilots: WebSocket[] = []
  for (let i = 0; i < 8; i++) {
    const socket = connect()
    await once(socket, 'open')
    pilots.push(socket)
  }
  await expect(once(connect(), 'open')).rejects.toThrow()
  for (const socket of pilots)
    socket.send(JSON.stringify({ seq: 1, command: { type: 'launch', value: { site: 2, config: design() } } }))
  const [hostSocket, guest] = pilots
  const initial = await until(hostSocket, (m) => m.tracks.length === 8 && !!m.shapes)
  expect(initial.shapes).toHaveLength(7)
  expect(initial.host).toBe(1)
  guest.send(JSON.stringify({ seq: 2, command: { type: 'rate', value: 4 } }))
  expect((await until(guest, (m) => m.ack === 2)).rate).toBe(1)
  hostSocket.close()
  await until(guest, (m) => m.host === 2)
  guest.send(JSON.stringify({ seq: 3, command: { type: 'rate', value: 2 } }))
  expect((await until(guest, (m) => m.ack === 3)).rate).toBe(2)
  guest.send(JSON.stringify({ seq: 4, command: { type: 'retire' } }))
  expect((await until(guest, (m) => m.ack === 4)).tracks).toHaveLength(6)
  const closed = Promise.all(pilots.slice(1).map((socket) => once(socket, 'close')))
  access.abort()
  await closed
})

test('a simulation exception closes only the failed room', async ({ onTestFinished }) => {
  const server = createServer()
  const report = vi.fn()
  serveCooperative(server, 'local', report)
  server.listen(0, 'localhost')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  const host = 'localhost:' + address.port
  const connect = (name: string) =>
    new WebSocket('ws://' + host + '/cooperative?' + name.repeat(32), { origin: 'http://' + host })
  const first = connect('a')
  await once(first, 'open')
  const second = connect('b')
  await once(second, 'open')
  const step = vi.spyOn(FlightRoom.prototype, 'step')
  onTestFinished(() => {
    step.mockRestore()
    first.terminate()
    second.terminate()
    server.close()
  })
  const closed = once(first, 'close')
  step.mockImplementationOnce(() => {
    throw new Error('Test simulation failure')
  })
  await closed
  expect(report).toHaveBeenCalledOnce()
  second.send(JSON.stringify({ seq: 1, command: { type: 'rate', value: 2 } }))
  expect((await until(second, (m) => m.ack === 1)).rate).toBe(2)
})
