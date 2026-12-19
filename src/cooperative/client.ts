import { integer, record } from '../validation.ts'
import { trial, type ReturnFlight } from './return-trial.ts'
import { DebrisView } from './debris-view.ts'
import { advanceWreckOrigin } from '../flight/separation.ts'
import { modal } from '../app/markup.ts'
import { createTraffic } from '../map/sandbox.ts'
import type { Runtime, Send } from '../app/controllers.ts'
import { canDevelop, type AppState } from '../app/profile.ts'
import type { Command } from '../flight/commands.ts'
import { Prediction } from './prediction.ts'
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
  durable = '',
  socket?: WebSocket,
  resume?: (flight: ReturnFlight) => void,
  workshop?: (draft: string, flying: boolean) => void,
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
  const url = new URL(durable ? '/host-flight?' + durable : '/cooperative?' + key, location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = socket ?? new WebSocket(url)
  const compare = trial(ws)
  let returning: ReturnFlight | undefined
  let unconfirmed: { seq: number; command: Command; tick: number }[] = []
  const early: Command[] = []
  const samples = new Samples()
  const shapes = new Map<number, Companion>()
  let seq = 0,
    at = 0,
    received = 0,
    latest: Update | undefined
  let prediction = new Prediction()
  let debris = new DebrisView()
  function sendCommand(command: Command) {
    if (returning && ws.readyState !== WebSocket.OPEN && allowed(command)) {
      returning.inputs.push({ tick: prediction.tick, command })
      return runtime.session.dispatch(command)
    }
    if (ws.readyState !== WebSocket.OPEN) {
      notify('Flight room disconnected')
      return false
    }
    if (socket && !status.authority && allowed(command)) {
      early.push(command)
      return runtime.session.dispatch(command)
    }
    const a = status.authority
    if (
      durable &&
      (!a ||
        (a.frozen && !['confirmRestore', 'cancelRestore'].includes(command.type)) ||
        (a.own !== 1 && a.controlled === a.own))
    )
      return false
    const data = JSON.stringify({
      seq: seq + 1,
      generation: a?.generation,
      command: durable && command.type === 'launch' ? { ...command, name: s.name } : command,
    })
    if (new TextEncoder().encode(data).length > 32768) {
      notify('Vehicle too large for shared flight')
      return false
    }
    if (allowed(command) && command.type !== 'launch' && !prediction.apply(seq + 1, command)) return false
    if (durable && allowed(command)) {
      unconfirmed.push({ seq: seq + 1, command, tick: prediction.tick })
      returning?.inputs.push({ tick: prediction.tick, command })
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
    if (type === 'impacts')
      return canDevelop(s) && status.authority?.own === 1 && !returning && sendCommand({ type, value })
    if (type === 'warp') {
      if (!available(status, 'warp') && !(status.authority?.holder && value === 1)) {
        notify(status.authority?.holder ? 'Only the warp holder can speed up time' : 'The host controls time')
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
    return (status.connected || !!socket) && sendCommand(command)
  }
  function receive(msg: Update) {
    const before = s.f
    if (msg.authority && msg.authority.generation !== status.authority?.generation) {
      prediction = new Prediction()
      debris = new DebrisView()
      samples.current.clear()
      samples.previous.clear()
      shapes.clear()
      seq = 0
      unconfirmed = []
    }
    if (msg.authority?.frozen && !status.authority?.frozen && !msg.authority.warning)
      notify('All ships paused')
    if (msg.authority && !msg.authority.frozen && status.authority?.frozen) notify('Crew flight resumed')
    if (msg.authority) {
      if (msg.authority.workshop) workshop?.(msg.authority.workshop, !!msg.state?.flight)
      s.career = !!msg.authority.lab
      if (msg.authority.lab) Object.assign(s.lab, msg.authority.lab)
    }
    unconfirmed = unconfirmed.filter((item) => item.seq > msg.ack)
    status.authority = msg.authority
    prediction.receive(msg)
    debris.receive(msg)
    const continuing = !!socket && !latest && !!before && !!prediction.session.state.f
    const replaced = !continuing && prediction.vessel !== status.vessel
    status.vessel = prediction.vessel
    latest = msg
    at = msg.tick
    received = performance.now()
    if (!status.connected && !continuing && s.view === 'pad') s.camera.zoom = s.zoom = 0.42
    Object.assign(status, {
      scenario: msg.scenario,
      pad: msg.id,
      ready: msg.ready?.includes(msg.id) ?? false,
      readyCount: msg.ready?.length ?? 0,
      connected: true,
      host: msg.authority ? !msg.authority.holder && msg.authority.own === 1 : msg.host === msg.id,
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
      if (runtime.session !== prediction.session) {
        runtime.session = prediction.session
        s.traffic = createTraffic(s.bodies)
      }
      if (replaced || !!before !== !!s.f) {
        // A formation launch benefits from a wide shot. Joining in orbit starts on the pilot.
        const shot = msg.scenario?.camera
        const airborne = s.f?.orbit || shot
        status.camera = s.f && !airborne && msg.tracks.length > 1 ? 'group' : undefined
        status.alternateZoom = status.camera === 'group' ? 1 : 0.32
        s.view = 'pad'
        s.clean = s.details = s.conditions = false
        s.editingNode = false
        s.objectId = null
        if (s.f && modal.open && !msg.authority?.warning) modal.close()
        if (shot?.tags != null) status.tags = shot.tags
        s.zoom = shot?.zoom ?? (airborne ? 0.82 : s.f ? 0.32 : 0.42)
        Object.assign(s.camera, {
          zoom: s.zoom,
          azimuth: shot?.azimuth ?? (airborne ? -1.09 : 0),
          tilt: shot?.tilt ?? (airborne ? -0.49 : 0),
        })
        if (s.f) s.config = s.f.config
      }
      if (s.f?.end && !before?.end) notify(s.f.end + ' · Open Crew to return to the pad')
    }
    if (msg.shapes) {
      status.impacts = msg.impacts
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
        const signature = JSON.stringify([msg.impacts, shape, t?.vessel, t?.stages, t?.body, pad])
        if (shapes.get(shape.id)?.signature === signature) continue
        const f = visualFlight(s.bodies, shape, t)
        f.impacts = msg.impacts
        f.t = msg.tick / 60 - runtime.session.state.epoch
        if (shape.wreck) f.wreck = { ...shape.wreck, time: shape.wreck.time - runtime.session.state.epoch }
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
    for (const command of early.splice(0)) sendCommand(command)
    samples.receive(msg)
    frame(received)
    if (
      msg.reason &&
      msg.reason !== lastReason &&
      (msg.rate === 1 || msg.rate === 10) &&
      (status.host || msg.contacts?.includes(msg.id))
    )
      notify(msg.reason)
    lastReason = msg.reason
    render()
  }
  let lastReason = ''
  let predictedUntil = performance.now()
  function frame(now: number) {
    if (socket && !latest && ws.readyState === WebSocket.OPEN && s.f) {
      // Keep the existing flight live until the first server update.
      while (predictedUntil + 1000 / 60 <= now && now - predictedUntil < 500) {
        runtime.session.tick()
        predictedUntil += 1000 / 60
      }
      return
    }
    if (!latest || !status.connected) return
    if (readyDraft && readyDraft !== s.config) ready(false)
    const elapsed = status.authority?.frozen ? 0 : Math.max(0, now - received)
    prediction.advance(
      returning
        ? returning.tick + Math.floor((now - returning.started) * 0.06)
        : prediction.target(at, elapsed, status.rate),
    )
    const tick = prediction.tick

    status.wreckAge =
      s.f?.end && s.f.wreck ? tick / 60 - runtime.session.state.epoch - s.f.wreck.time : undefined
    status.pilots = []
    s.companions = []
    s.fleet.peers = []
    for (const id of latest.roster) {
      if (id === latest.id) continue
      const obj = shapes.get(id),
        t = samples.current.get(id)
      const name =
        'P' + id + (id === latest.host ? (status.authority?.holder ? ' · Warp holder' : ' · Host') : '')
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
      const point = estimate(t, tick / 60, samples.previous.get(id), elapsed, status.rate)
      const f = obj.at()
      const { stages: _count, packs, power, ...motion } = point
      obj.stale = point.stale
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
      if (t.frozen && !t.landed) {
        f.end = t.status
        if (f.wreck && tick / 60 > t.t) advanceWreckOrigin(f, tick / 60 - t.t)
      }
      if (!t.frozen || t.landed || (f.wreck && f.t - f.wreck.time < 5)) s.companions.push(obj)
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
    const core = status.scenario && shapes.get(status.scenario.owner)?.at()
    const subject =
      s.view === 'pad' && status.camera
        ? (s.companions.find((o) => o.id === status.camera && o.b === s.f?.b)?.at() ?? s.f)
        : s.f
    s.mapDebris = debris.frame(subject, tick, s.view === 'map' && s.showDebris, core)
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
    else if (record(data) && integer(data.commit) && integer(data.ack)) {
      const ack = data.ack
      returning = {
        tick: data.commit,
        started: performance.now(),
        inputs: unconfirmed.filter((item) => item.seq > ack),
      }
    } else if (record(data) && data.cancelReturn) returning = undefined
    else compare(data)
  }
  ws.onclose = (event) => {
    window.removeEventListener('pagehide', close)
    if (durable && returning && resume) return resume(returning)
    if (socket && !latest) return location.reload()
    if (durable && event.code === 4000) return location.assign('/systems')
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
  const close = () => ws.close()
  window.addEventListener('pagehide', close)
  return {
    frame,
    manage: (type: string, value?: unknown) => sendCommand({ type, value }),
    send,
    time: () => (latest ? prediction.tick / 60 : runtime.session.state.epoch + (s.f?.t ?? 0)),
    ready,
    triggerScenario: () => status.host && status.scenario?.armed && sendCommand({ type: 'triggerScenario' }),
    launchTogether: () => sendCommand({ type: 'launchTogether' }),
    retire: () => sendCommand({ type: 'retire' }),
    stop: () => sendCommand({ type: 'stop' }),
  }
}
