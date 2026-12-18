import { resolveContacts, freeFlight, type Sweep } from '../src/flight/contact.ts'
import { pads } from '../src/cooperative/pads.ts'
import type { Design } from '../src/vehicle/parts.ts'
import { WebSocketServer, type WebSocket } from 'ws'
import type { IncomingMessage } from 'node:http'
import type { UpgradeServer } from './fleet.ts'
import { createSession, type Session } from '../src/flight/session.ts'
import { rotateLanded } from '../src/flight/rotation.ts'
import { terrainAt } from '../src/world/surface.ts'
import { measure } from '../src/flight/sim.ts'
import { Mission, track, dt, type Pilot } from '../src/cooperative/model.ts'
import { Feed } from '../src/cooperative/wire.ts'
import { allowed, rates, roomKey, type Update } from '../src/cooperative/protocol.ts'
import { integer, record } from '../src/validation.ts'
import { required } from '../src/required.ts'

type Member = {
  id: number
  socket: Pick<WebSocket, 'send' | 'bufferedAmount' | 'terminate' | 'ping'>
  session: Session
  ack: number
  ready?: Design
  geometry: boolean
  dirty: boolean
  feed: Feed
  stop: boolean
  cues?: string[]
  notice?: string
  received: number
  contacts: Set<number>
  alive: boolean
}
export class FlightRoom {
  clock = new Mission()
  members = new Map<number, Member>()
  frame = 0
  rate = 1
  constructor() {
    this.clock.running = true
  }
  get host() {
    return this.members.keys().next().value
  }
  join(socket: Member['socket']) {
    const id = required(pads.find((p) => !this.members.has(p.id))).id
    const member: Member = {
      id,
      socket,
      session: createSession(),
      ack: 0,
      geometry: true,
      dirty: true,
      feed: new Feed(),
      stop: false,
      received: 0,
      contacts: new Set(),
      alive: true,
    }
    this.members.set(id, member)
    this.refresh()
    return member
  }
  refresh() {
    for (const m of this.members.values()) m.geometry = m.dirty = true
  }
  leave(id: number) {
    this.members.delete(id)
    this.clock.pilots.delete(id)
    if (this.clock.rate !== 1) {
      this.clock.rate = 1
      this.clock.reason = 'Pilot left'
    }
    this.refresh()
  }
  input(m: Member, data: unknown) {
    if (!record(data) || !integer(data.seq) || data.seq !== m.ack + 1) return
    m.ack = data.seq
    m.dirty = true
    const c = data.command
    if (!record(c)) return
    const clock = this.clock
    if (c.type === 'rate') {
      if (this.host === m.id && integer(c.value) && rates.includes(c.value)) {
        clock.rate = c.value
        clock.reason = ''
      }
      return
    }
    if (c.type === 'stop') {
      m.stop = !!m.session.state.f?.node && !m.stop
      return
    }
    if (c.type === 'retire') {
      clock.pilots.delete(m.id)
      m.session = createSession()
      m.stop = false
      this.refresh()
      return
    }
    if (c.type === 'ready' && !m.session.state.f) {
      if (c.value === null) {
        if (!m.ready) return
        delete m.ready
      } else {
        // A pilot must withdraw before submitting a different draft.
        if (m.ready) return
        const check = createSession()
        if (!check.dispatch({ type: 'launch', value: { site: 2, config: c.value } })) {
          m.notice = 'Check the vehicle and liftoff thrust before joining'
          return
        }
        m.ready = required(check.state.f).config
      }
      this.refresh()
      return
    }
    if (c.type === 'launchTogether') {
      const ready = [...this.members.values()].filter((p) => p.ready)
      if (m.id === this.host && ready.length >= 2) for (const pilot of ready) this.launch(pilot, pilot.ready)
      return
    }
    if (!allowed(c)) return
    if (c.type === 'launch') {
      if (m.session.state.f || !record(c.value) || c.value.site !== 2) return
      this.launch(m, c.value.config)
      return
    }
    if (!m.session.dispatch(c)) return
    if (c.type === 'stage') this.refresh()
    if (!m.session.state.f?.node) m.stop = false
    if (
      clock.rate > 4 &&
      ['trim', 'throttle', 'stage', 'surge', 'slide', 'heave', 'relaunch'].includes(c.type)
    ) {
      clock.rate = 1
      clock.reason = 'P' + m.id + ' · flight control'
    }
  }
  private nextVessel = 1
  private launch(m: Member, config: unknown) {
    const clock = this.clock
    const session = createSession({ epoch: clock.tick / 60 })
    session.subscribe((e) => {
      if (e.message) m.notice = e.message
      if (['launch', 'liftoff', 'staged', 'orbit', 'landed', 'ended'].includes(e.type)) {
        m.cues ??= []
        if (m.cues.length < 8) m.cues.push(e.type === 'ended' ? 'impact' : e.type)
      }
    })
    if (!session.dispatch({ type: 'launch', value: { site: 2, config } })) {
      m.notice = 'Launch rejected · Check the vehicle and thrust'
      return
    }
    const f = required(session.state.f)
    // Give each vehicle a separate launch site in the rotating Terra frame.
    rotateLanded(f, pads[m.id - 1].metres / (f.b.R * f.b.spin))
    const h = terrainAt(f.b, measure(f), 0) + 1
    f.x *= 1 + h / f.b.R
    f.y *= 1 + h / f.b.R
    rotateLanded(f, 0)
    delete m.ready
    m.session = session
    for (const key of this.lastTouch.keys())
      if (key.split('-').includes(String(m.id))) this.lastTouch.delete(key)
    clock.pilots.set(m.id, { id: m.id, vessel: this.nextVessel++, f, steer: 0, ack: 0 })
    clock.rate = 1
    clock.reason = ''
    this.refresh()
  }
  private moving: Sweep[] = []
  private lastTouch = new Map<string, number>()
  private impact = false
  private resolveContacts = () => {
    resolveContacts(this.moving, dt, (a, b, speed) => {
      for (const m of this.members.values()) {
        m.contacts.add(a)
        m.contacts.add(b)
      }
      this.clock.rate = 1
      // A sustained push still resolves every tick. Only the first touch
      // interrupts the normal publication cadence and announces speed.
      const pair = a + '-' + b
      const last = this.lastTouch.get(pair)
      this.lastTouch.set(pair, this.clock.tick)
      if (last !== undefined && this.clock.tick - last < 30) return
      this.impact = true
      this.clock.reason = 'P' + a + ' and P' + b + ' · contact at ' + speed.toFixed(1) + ' m/s'
    })
    this.moving.length = 0
  }
  advance = (p: Pilot) => {
    const m = required(this.members.get(p.id)),
      f = p.f
    const body = f.b,
      before = f.stages.length,
      hull = f.hull,
      end = f.end
    const start = this.clock.pilots.size > 1 && freeFlight(f) ? { x: f.x, y: f.y, z: f.z } : undefined
    m.session.tick()
    if (start && body === f.b && freeFlight(f)) this.moving.push({ id: p.id, f, start })
    if (m.stop && (!f.node || (p.pauseAt !== undefined && (this.clock.tick + 1) / 60 + 1e-8 >= p.pauseAt)))
      m.stop = false
    if (body !== f.b || before !== f.stages.length || hull !== f.hull || end !== f.end) this.refresh()
  }
  step() {
    const clock = this.clock
    for (const m of this.members.values()) {
      const p = clock.pilots.get(m.id)
      if (p) p.pauseAt = m.stop && p.f.node ? m.session.state.epoch + p.f.node.at : undefined
    }
    this.impact = false
    clock.frame(this.advance, this.resolveContacts)
    const change = this.rate !== clock.rate
    this.rate = clock.rate
    this.frame++
    if (!this.impact && !change && this.frame % (clock.rate > 4 ? 2 : 6)) return
    const tracks = [...clock.pilots.values()].map((p) => {
      const t = track(p)
      t.t += required(this.members.get(p.id)).session.state.epoch
      return t
    })
    const ready = [...this.members.values()].filter((p) => p.ready).map((p) => p.id)
    for (const m of this.members.values()) {
      m.received = 0
      if (m.socket.bufferedAmount > 262144) {
        m.dirty = true
        continue
      }
      const full = m.contacts.size > 0 || change || m.dirty || this.frame % 60 === 0
      const msg: Update = {
        id: m.id,
        host: required(this.host),
        roster: [...this.members.keys()],
        ready: ready.length ? ready : undefined,
        tick: clock.tick,
        contacts: m.contacts.size ? [...m.contacts] : undefined,
        rate: clock.rate,
        reason: clock.reason,
        ack: m.ack,
        message: m.notice,
        cues: m.cues,
        stop: m.stop,
        tracks,
        state: full ? m.session.snapshot() : undefined,
      }
      m.feed.thin(msg)
      if (m.geometry) {
        msg.shapes = []
        for (const pilot of this.members.values())
          if (pilot.ready && pilot !== m)
            msg.shapes.push({ id: pilot.id, design: pilot.ready, capsule: false })
        for (const { id, f } of clock.pilots.values())
          if (id !== m.id) msg.shapes.push({ id, design: f.hull ?? f.config, capsule: !!f.capsule })
        m.geometry = false
      }
      m.socket.send(JSON.stringify(msg))
      m.contacts.clear()
      m.dirty = false
      delete m.notice
      delete m.cues
    }
  }
}

export function serveCooperative(
  server: UpgradeServer,
  authorize: 'local' | ((req: IncomingMessage) => AbortSignal | undefined),
  failed?: (error: Error) => void,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 })
  const rooms = new Map<string, FlightRoom>()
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
      sockets.clients.size >= 64 ||
      (rooms.get(key)?.members.size ?? 0) >= pads.length
    ) {
      socket.destroy()
      return
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      const room = rooms.get(key) ?? new FlightRoom()
      rooms.set(key, room)
      if (!timer) {
        due = performance.now()
        timer = setInterval(tick, 5)
      }
      const m = room.join(ws)
      const close = () => ws.terminate()
      signal?.addEventListener('abort', close, { once: true })
      ws.on('error', close)
      ws.on('pong', () => {
        m.alive = true
      })
      ws.on('close', () => {
        signal?.removeEventListener('abort', close)
        room.leave(m.id)
        if (!room.members.size && rooms.get(key) === room) rooms.delete(key)
      })
      ws.on('message', (data, binary) => {
        if (binary || !Buffer.isBuffer(data) || ++m.received > 64) {
          ws.close(1008)
          return
        }
        try {
          room.input(m, JSON.parse(data.toString()))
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
      for (const room of rooms.values()) {
        room.clock.rate = 1
        room.clock.reason = 'Server behind'
      }
    }
    while (due <= now) {
      for (const [key, room] of rooms) {
        try {
          room.step()
        } catch (error) {
          rooms.delete(key)
          for (const m of room.members.values()) m.socket.terminate()
          if (failed && error instanceof Error) failed(error)
          else console.error('Shared flight stopped after a simulation error')
        }
      }
      due += 1000 / 60
    }
  }
  const heartbeat = setInterval(() => {
    for (const r of rooms.values())
      for (const m of r.members.values()) {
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
