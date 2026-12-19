import { allowed } from '../src/cooperative/protocol.ts'
import { roomProof, type Input } from '../src/cooperative/transfer.ts'
import { once } from 'node:events'
import type { WebSocket } from 'ws'
import { catchUp, sample } from '../src/cooperative/transfer.ts'
import type { HostFlight } from '../src/cooperative/host.ts'
import { record } from '../src/validation.ts'

export type Transition = { head: string; attempt: string; ticket: string }
async function receive(ws: WebSocket) {
  if (ws.readyState !== ws.OPEN) throw Error('Transfer closed')
  const closed = new AbortController()
  const stop = () => closed.abort()
  ws.once('close', stop)
  const signal = AbortSignal.any([closed.signal, AbortSignal.timeout(10000)])
  const packet: unknown[] = await once(ws, 'message', { signal }).finally(() => ws.off('close', stop))
  const [bytes, binary] = packet
  if (binary || !Buffer.isBuffer(bytes)) throw Error('Invalid transfer')
  const data: unknown = JSON.parse(bytes.toString())
  if (!record(data)) throw Error('Invalid transfer')
  return data
}
export async function verify<T extends { flight: HostFlight; promote: (socket: WebSocket) => Promise<void> }>(
  ws: WebSocket,
  open: (change: Transition) => Promise<T>,
) {
  const send = (data: object) => ws.send(JSON.stringify(data))
  send({ probe: true })
  const start = performance.now()
  if ((await receive(ws)).pong !== true) throw Error('Missing probe response')
  const latency = performance.now() - start
  if (latency > 600) throw Error('Connection too slow')
  send({ ready: true })
  const { head, attempt, ticket } = await receive(ws)
  if (typeof head !== 'string' || typeof attempt !== 'string' || typeof ticket !== 'string')
    throw Error('Bad request')
  const staged = await open({ head, attempt, ticket })
  const { room } = staged.flight
  for (let i = 0; i < 3; i++) {
    send({ compare: room.tick })
    const packet = await receive(ws)
    if (!sample(packet) || packet.tick <= room.tick) throw Error('Invalid comparison')
    catchUp(room, packet, 'pilot')
  }
  const cut = room.tick + Math.max(36, Math.ceil(latency * 0.18))
  send({ cut })
  const final = await receive(ws)
  if (!sample(final) || final.tick !== cut) throw Error('Missed cutover')
  catchUp(room, final, 'pilot')
  await staged.promote(ws)
  send({ owned: cut })
  // Everything after the agreed tick was prediction until the durable commit.
  const tail = await receive(ws)
  if (!sample(tail)) throw Error('Bad controls')
  catchUp(room, tail, 'none')
  return staged
}

// Verify actual room steps, including unattended powered flights, before
// relinquishing the lease. A slow or hidden browser leaves the server in charge.
export class ReturnTrial {
  private inputs: Input[] = []
  private sent = 0
  private verified = 0
  private matches = 0
  private cut = 0
  private ready = false
  private started = performance.now()
  private token = crypto.randomUUID()
  private ws: WebSocket
  private flight: HostFlight
  constructor(ws: WebSocket, flight: HostFlight) {
    this.ws = ws
    this.flight = flight
    this.sent = this.verified = flight.room.tick
    ws.send(JSON.stringify({ trial: this.token, start: flight.snapshot().current }))
  }
  message(data: unknown) {
    if (!record(data)) return
    if (data.trial === this.token) {
      if (data.checked === this.sent && this.sent !== this.verified) {
        this.verified = this.sent
        this.matches++
      }
      if (this.cut && data.ready === this.cut) this.ready = true
    } else if (allowed(data.command)) this.inputs.push({ tick: this.flight.room.tick, command: data.command })
  }
  step() {
    const room = this.flight.room
    if (
      !this.flight.canReturn ||
      this.ws.readyState !== this.ws.OPEN ||
      performance.now() - this.started > 4000
    )
      return 'cancel'
    if (this.cut) {
      if (room.tick < this.cut) return
      if (!this.ready || room.tick !== this.cut) return 'cancel'
      this.ws.send(JSON.stringify({ trial: this.token, commit: this.cut, ack: this.flight.ownerSequence }))
      return 'commit'
    }
    if (this.matches === 3) {
      this.cut = room.tick + 36
      this.ws.send(JSON.stringify({ trial: this.token, cut: this.cut }))
    } else if (room.tick - this.sent >= 8 && this.sent === this.verified) {
      this.sent = room.tick
      this.ws.send(
        JSON.stringify({
          trial: this.token,
          compare: { tick: this.sent, proof: roomProof(room), inputs: this.inputs },
        }),
      )
      this.inputs = []
    }
  }
}
