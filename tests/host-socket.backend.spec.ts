import { expect, test, vi } from 'vitest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { hostFlights } from '../server/host-flight.ts'
import { localServerURL } from './browser-helpers.ts'
import { isUpdate } from '../src/cooperative/protocol.ts'
import { design } from '../src/vehicle/parts.ts'

test('the server owns the final save even after the host login is revoked', async ({ onTestFinished }) => {
  const server = createServer()
  const close = new AbortController()
  const identity = {
    subject: 'pilot',
    sessionId: 'sid',
    token: 'token',
    refreshToken: 'refresh',
    expires: Date.now() + 300000,
  }
  const login = { identity, close, play: { system: { id: 'sky', host: true }, run: 'first' } }
  const stored = Promise.withResolvers<void>()
  let payload = ''
  const upload = 'https://example.test/upload'
  const fetcher = vi.fn(async (input: string, init: RequestInit) => {
    if (typeof init.body !== 'string') throw Error('Expected JSON')
    if (input === upload) {
      payload = init.body
      return Response.json({ storageId: 'file' })
    }
    const request: unknown = JSON.parse(init.body)
    if (!request || typeof request !== 'object' || !('path' in request)) throw Error('Missing path')
    const reply = (value: unknown) => Response.json({ status: 'success', value })
    switch (request.path) {
      case 'players:current':
        return reply({ id: 'pilot', displayName: 'Sky' })
      case 'rooms:acquire':
        return reply({ revision: 0, epoch: 1, generation: 1 })
      case 'rooms:renew':
        return reply(true)
      case 'rooms:upload':
        return reply(upload)
      case 'rooms:save':
        if (close.signal.aborted) stored.resolve()
        return reply(1)
      default:
        throw Error('Unknown request')
    }
  })
  vi.stubGlobal('fetch', fetcher)
  hostFlights(server, 'https://example.convex.cloud', 'synthetic', (req) =>
    req.headers.cookie ? login : undefined,
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  onTestFinished(() => {
    close.abort()
    server.close()
  })
  const origin = localServerURL(server).replace('http', 'ws') + '/host-flight?'
  await expect(once(new WebSocket(origin + 'system=sky'), 'open')).rejects.toThrow()
  const options = { headers: { cookie: 'session' } }
  await expect(once(new WebSocket(origin + 'ticket=bad', options), 'open')).rejects.toThrow()
  const ws = new WebSocket(origin + 'system=sky', options)
  const packet = async () => {
    const data: unknown = (await once(ws, 'message'))[0]
    if (!Buffer.isBuffer(data)) throw Error('Missing update')
    const update: unknown = JSON.parse(data.toString())
    if (!isUpdate(update) || !update.authority) throw Error('Not a room')
    return update.authority
  }
  const a = await packet()
  expect(a.own).toBe(1)
  ws.send(
    JSON.stringify({
      seq: 1,
      generation: a.generation,
      command: { type: 'launch', value: { site: 2, config: design() } },
    }),
  )
  expect((await packet()).launch).toBe(true)
  close.abort()
  await stored.promise
  expect(payload).toContain('launchSnapshot')
  expect(payload).not.toContain('refresh')
})
