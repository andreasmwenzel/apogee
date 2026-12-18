import { modal } from '../app/markup.ts'
import { createTraffic } from '../map/sandbox.ts'
import type { Runtime, Send } from '../app/controllers.ts'
import type { AppState } from '../app/profile.ts'
import type { Command } from '../flight/commands.ts'
import { createSession } from '../flight/session.ts'
import type { Flight } from '../flight/sim.ts'
import { distance, estimate, visualFlight } from './model.ts'
import { Samples } from './wire.ts'
import { available, allowed, isUpdate, rates, type Update, type SharedStatus } from './protocol.ts'

export interface Companion {
  id: string
  mode: 'shared'
  b: Flight['b']
  at: () => Flight
  vessel?: number
  signature: string
  pad?: number
  stale?: boolean
}
export function connectMission(
  key: string,
  s: AppState,
  runtime: Runtime,
  render: () => void,
  notify: (message: string) => void,
) {
  const status: SharedStatus = {
    pad: 1,
    tags: true,
    ready: false,
    readyCount: 0,
    connected: false,
    host: false,
    rate: 1,
    name: 'Connecting',
    reason: '',
    stop: false,
    pilots: [],
  }
  s.shared = status
  s.showTraffic = true
  const url = new URL('/cooperative?' + key, location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(url)
  const samples = new Samples()
  const shapes = new Map<number, Companion>()
  let seq = 0,
    tick = 0,
    at = 0,
    received = 0,
    latest: Update | undefined
  const pending: { seq: number; tick: number; command: Command }[] = []
  function sendCommand(command: Command) {
    if (ws.readyState !== WebSocket.OPEN) {
      notify('Flight room disconnected')
      return false
    }
    const data = JSON.stringify({ seq: seq + 1, command })
    if (new TextEncoder().encode(data).length > 32768) {
      notify('Vehicle too large for shared flight')
      return false
    }
    ws.send(data)
    seq++
    return true
  }
  let readyDraft: typeof s.config | undefined
  function ready(enabled: boolean) {
    if (!status.connected || (!enabled && !readyDraft)) return
    if (sendCommand({ type: 'ready', value: enabled ? s.config : null }))
      readyDraft = enabled ? s.config : undefined
  }
  const send: Send = (...[type, value]) => {
    if (type === 'warp') {
      if (!available(status, 'warp')) {
        notify('The host controls time')
        return false
      }
      const i = rates.indexOf(status.rate)
      const next =
        typeof value === 'number'
          ? value
          : value === 'down' || value === 'physicsDown'
            ? rates[Math.max(0, i - 1)]
            : value === 'physicsUp'
              ? Math.min(4, status.rate + 1)
              : (rates[i + 1] ?? 1)
      return sendCommand({ type: 'rate', value: next })
    }
    if (type === 'pause') {
      if (value !== true) notify('Shared time keeps running')
      return false
    }
    const command = { type, value }
    if (!allowed(command)) {
      notify('Unavailable in shared flight')
      return false
    }
    if (type === 'launch') return sendCommand(command)
    if (!status.connected || !runtime.session.dispatch(command)) return false
    if (!sendCommand(command)) return false
    pending.push({ seq, tick, command })
    return true
  }
  function advance(target: number) {
    if (!s.f) {
      tick = target
      return
    }
    while (tick < target) {
      runtime.session.tick()
      tick++
    }
  }
  function receive(msg: Update) {
    const before = s.f
    const vessel = msg.tracks.find((t) => t.id === msg.id)?.vessel
    const replaced = vessel !== status.vessel
    status.vessel = vessel
    const changed = latest?.rate !== msg.rate
    latest = msg
    at = msg.tick
    received = performance.now()
    if (!status.connected && s.view === 'pad') s.camera.zoom = s.zoom = 0.42
    Object.assign(status, {
      pad: msg.id,
      ready: msg.ready?.includes(msg.id) ?? false,
      readyCount: msg.ready?.length ?? 0,
      connected: true,
      host: msg.host === msg.id,
      name: 'P' + msg.id,
      reason: msg.reason,
      stop: msg.stop,
      rate: msg.rate,
    })
    Object.assign(s.fleet, { status: 'online', count: msg.roster.length, callsign: status.name })
    if (msg.ack === seq && !status.ready) readyDraft = undefined
    if (msg.message) notify(msg.message)
    // Only the authority plays flight events. Prediction can replay a command several times.
    if (s.sound) for (const cue of msg.cues ?? []) runtime.sound?.cue(cue)
    if (msg.state) {
      const target = changed ? msg.tick : Math.max(tick, msg.tick)
      while (pending.length && pending[0].seq <= msg.ack) pending.shift()
      if (msg.state.flight || before) {
        const next = createSession({ checkpoint: msg.state })
        if (!replaced && before && next.state.f && runtime.session.state.epoch === next.state.epoch) {
          // Keep body and design identity stable for map targets, geometry and rendering.
          const f = next.state.f
          f.bodies = s.bodies
          f.b = s.bodies[f.b.id]
          f.config = before.config
          Object.assign(runtime.session.state, next.state, { bodies: s.bodies })
        } else {
          runtime.session = next
          s.traffic = createTraffic(s.bodies)
        }
        tick = msg.tick
        for (const item of pending) {
          advance(Math.min(target, item.tick))
          runtime.session.dispatch(item.command)
        }
        advance(target)
      }
      if (replaced || !!before !== !!s.f) {
        status.camera = s.f && msg.tracks.length > 1 ? 'group' : undefined
        s.view = 'pad'
        s.clean = s.details = s.conditions = false
        s.editingNode = false
        s.objectId = null
        if (s.f && modal.open) modal.close()
        s.zoom = s.f ? 0.32 : 0.42
        Object.assign(s.camera, { zoom: s.zoom, azimuth: 0, tilt: 0 })
        if (s.f) s.config = s.f.config
      }
      if (s.f?.end && !before?.end) notify(s.f.end + ' · Open Crew to return to the pad')
    }
    if (msg.shapes) {
      const active = msg.shapes.map((shape) => shape.id)
      for (const id of shapes.keys())
        if (!active.includes(id)) {
          shapes.delete(id)
          samples.current.delete(id)
          samples.previous.delete(id)
        }
      for (const shape of msg.shapes) {
        const t = msg.tracks.find((t) => t.id === shape.id)
        const pad = msg.ready?.includes(shape.id) ? shape.id : undefined
        if (!pad && !t) continue
        const signature = JSON.stringify([shape, t?.vessel, t?.stages, t?.body, pad])
        if (shapes.get(shape.id)?.signature === signature) continue
        const f = visualFlight(s.bodies, shape, t)
        shapes.set(shape.id, {
          id: 'crew-' + shape.id,
          mode: 'shared',
          vessel: t?.vessel,
          pad,
          signature,
          b: f.b,
          at: () => f,
        })
      }
    }
    samples.receive(msg)
    frame(received)
    if (
      msg.reason &&
      msg.reason !== lastReason &&
      msg.rate === 1 &&
      (status.host || msg.contacts?.includes(msg.id))
    )
      notify(msg.reason)
    lastReason = msg.reason
    render()
  }
  let lastReason = ''
  function frame(now: number) {
    if (!latest || !status.connected) return
    if (readyDraft && readyDraft !== s.config) ready(false)
    const elapsed = Math.max(0, now - received)
    const target = at + Math.floor(Math.min(500, elapsed) * 0.06 * status.rate)
    if (target - tick < 600) advance(target)
    status.pilots = []
    s.companions = []
    s.fleet.peers = []
    for (const id of latest.roster) {
      if (id === latest.id) continue
      const obj = shapes.get(id),
        t = samples.current.get(id)
      const name = 'P' + id + (id === latest.host ? ' · Host' : '')
      if (obj?.pad) {
        obj.b = obj.at().b = s.bodies[2]
        s.companions.push(obj)
        status.pilots.push(name + ' · Pad ' + id + ' · Ready')
        continue
      }
      if (!obj || !t) {
        status.pilots.push(name + ' · Pad ' + id + ' · Preparing')
        continue
      }
      // Compare both poses on the same simulation tick. A fractional tick
      // of skew at orbital speed can exceed the entire separation.
      const point = estimate(t, tick / 60, samples.previous.get(id))
      const f = obj.at()
      const { stages: _count, packs, power, ...motion } = point
      obj.stale = point.stale || elapsed > 500
      Object.assign(f, motion, {
        b: s.bodies[t.body],
        phase: t.status,
        t: tick / 60 - runtime.session.state.epoch,
        gear: t.gear,
        landed: t.landed,
        chutes: packs ?? [],
        chute: packs?.reduce((max, p) => Math.max(max, p.open), 0) ?? 0,
        thrust: obj.stale || f.capsule ? 0 : (power ?? 0),
        throttle: power ?? 0,
        yaw: t.yaw ?? 0,
        bank: t.bank ?? 0,
      })
      obj.b = f.b
      const range = s.f && s.f.b === f.b ? Math.round(distance(s.f, f)) + ' m' : f.b.name
      status.pilots.push(name + ' · ' + range + ' · ' + (obj.stale ? 'Stale' : t.status))
      if (!t.frozen || t.landed) s.companions.push(obj)
      s.fleet.peers.push({
        id: obj.id,
        name,
        kind: 'pilot',
        b: f.b,
        vertices: [],
        rate: status.rate,
        duration: 0,
        at: obj.at,
      })
    }
    if (
      status.camera &&
      status.camera !== 'group' &&
      !s.companions.some((o) => o.id === status.camera && !o.pad && o.b === s.f?.b)
    )
      status.camera = undefined
    runtime.dirty = true
  }
  ws.onmessage = (event: MessageEvent<string>) => {
    const data: unknown = JSON.parse(event.data)
    if (isUpdate(data)) receive(data)
  }
  ws.onclose = () => {
    readyDraft = undefined
    status.camera = undefined
    status.ready = false
    status.readyCount = 0
    status.connected = false
    status.name = 'Disconnected'
    status.pilots = []
    status.host = false
    s.fleet.count = 0
    status.reason = 'Room closed or full'
    s.fleet.status = 'offline'
    s.fleet.peers = []
    s.companions = []
    render()
  }
  window.addEventListener('pagehide', () => ws.close())
  return {
    frame,
    send,
    time: () => tick / 60,
    ready,
    launchTogether: () => sendCommand({ type: 'launchTogether' }),
    retire: () => sendCommand({ type: 'retire' }),
    stop: () => sendCommand({ type: 'stop' }),
  }
}
