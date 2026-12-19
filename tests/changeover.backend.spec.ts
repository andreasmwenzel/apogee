import { onTestFinished, expect, test, vi } from 'vitest'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { verify, ReturnTrial } from '../server/changeover.ts'
import { HostFlight } from '../src/cooperative/host.ts'
import { roomProof } from '../src/cooperative/transfer.ts'
import { localServerURL } from './browser-helpers.ts'
import { record, integer } from '../src/validation.ts'

async function pair() {
  const server = createServer()
  const sockets = new WebSocketServer({ server })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const client = new WebSocket(localServerURL(server).replace('http', 'ws'))
  const peer: unknown = (await once(sockets, 'connection'))[0]
  if (!(peer instanceof WebSocket)) throw Error('Missing socket')
  await once(client, 'open')
  const read = async () => {
    const data: unknown = (await once(client, 'message'))[0]
    if (!Buffer.isBuffer(data)) throw Error('No frame')
    const packet: unknown = JSON.parse(data.toString())
    if (!record(packet)) throw Error('Invalid frame')
    return packet
  }
  return {
    client,
    peer,
    read,
    close: () => {
      client.terminate()
      peer.terminate()
      sockets.close()
      server.close()
    },
  }
}

test.each(['match', 'diverge', 'disconnect'])('staged transfer over a socket with %s', async (scenario) => {
  const { client, peer, read, close } = await pair()
  onTestFinished(close)
  const flight = new HostFlight('sky', 0, async () => {})
  flight.connect('pilot', 'Jo', true, () => {})
  const promote = vi.fn(async () => {})
  const staged = { flight, promote }
  const result = verify(peer, async () => staged)
  expect(await read()).toEqual({ probe: true })
  client.send(JSON.stringify({ pong: true }))
  expect(await read()).toEqual({ ready: true })
  client.send(JSON.stringify({ head: 'now', ticket: 'visit', attempt: 'one' }))
  const proof = roomProof(flight.room)
  const send = (tick: number) => client.send(JSON.stringify({ proof, inputs: [], tick }))
  for (let i = 0; i < 3; i++) {
    expect(await read()).toEqual({ compare: i })
    if (scenario !== 'match') {
      if (scenario === 'diverge') client.send(JSON.stringify({ proof: 'different', tick: 1, inputs: [] }))
      else client.close()
      await expect(result).rejects.toThrow()
      expect(promote).not.toHaveBeenCalled()
      return
    }
    send(i + 1)
  }
  const { cut } = await read()
  if (!integer(cut)) throw Error('Missing cutover')
  expect(cut).toBeGreaterThan(3)
  expect(promote).not.toHaveBeenCalled()
  send(cut)
  expect(await read()).toEqual({ owned: cut })
  expect(promote).toHaveBeenCalledTimes(1)
  send(cut + 2)
  expect(await result).toBe(staged)
  expect(flight.room.tick).toBe(cut + 2)
})

test('return needs matching checks and a ready browser before the agreed tick', async ({
  onTestFinished,
}) => {
  const { peer, read, close } = await pair()
  onTestFinished(close)
  const flight = new HostFlight('sky', 0, async () => {})
  flight.connect('pilot', 'Jo', true, () => {})
  vi.spyOn(flight, 'canReturn', 'get').mockReturnValue(true)
  for (const ready of [false, true]) {
    const trial = new ReturnTrial(peer, flight)
    const start = await read()
    for (let i = 0; i < 3; i++) {
      flight.room.tick += 8
      expect(trial.step()).toBeUndefined()
      const { compare } = await read()
      expect(compare).toMatchObject({ tick: flight.room.tick, proof: roomProof(flight.room) })
      trial.message({ trial: start.trial, checked: flight.room.tick })
    }
    trial.step()
    const { cut } = await read()
    if (!integer(cut)) throw Error('Missing return tick')
    if (ready) trial.message({ trial: start.trial, ready: cut })
    flight.room.tick = cut
    expect(trial.step()).toBe(ready ? 'commit' : 'cancel')
    if (ready) expect(await read()).toMatchObject({ commit: cut, ack: 0 })
  }
})
