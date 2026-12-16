import type { Body, Scale } from '../world/system.ts'
import type { Flight } from '../flight/sim.ts'
import type { Traffic } from '../map/sandbox.ts'
import { readMessage, type Pilot, type Orbit } from './protocol.ts'
import { required } from '../required.ts'
import { coast, orbitGeometry, period } from '../flight/maneuvers.ts'
import { measure, stableOrbit, tau } from '../flight/sim.ts'

const slug = /^[\w-]{1,32}$/

interface PilotTraffic extends Traffic {
  kind: 'pilot'
  rate: number
  duration: number
}
export interface FleetState {
  room: string
  count: number
  status: 'offline' | 'connecting' | 'online'
  callsign: string
  sharing: boolean
  peers: PilotTraffic[]
  scores: Map<string, number[]>
}
interface SessionView {
  f: Flight | null
  scale: Scale
  bodies: Body[]
  warp: number
}
export type FleetClient = ReturnType<typeof connectFleet>
function ship({ id, name }: Pilot, orbit: Orbit, bodies: Body[], age = 0): PilotTraffic {
  const [body, x, y, z, vx, vy, vz, rate] = orbit
  const b = bodies[body]
  const seed = { b, x, y, z, vx, vy, vz }
  const path = required(orbitGeometry(seed), 'Invalid pilot trajectory')
  const received = performance.now() - age
  return {
    id,
    name,
    kind: 'pilot',
    b,
    rate,
    duration: period(seed),
    vertices: Array.from({ length: 193 }, (_, i) => path.point((tau * i) / 192)),
    // The sender owns the mission clock. Cap prediction if its tab goes to sleep.
    at: () => coast(seed, rate * Math.min(1, (performance.now() - received) / 1000)),
  }
}

export function emptyFleet(room = ''): FleetState {
  return {
    room: slug.test(room) ? room : '',
    count: 0,
    status: 'offline',
    callsign: '',
    sharing: false,
    peers: [],
    scores: new Map<string, number[]>(),
  }
}
export function connectFleet(
  s: SessionView & { fleet: FleetState; pause: boolean; system?: { id: string } },
  active: () => SessionView = () => s,
) {
  const room = s.system ? '' : (new URLSearchParams(location.search).get('room') ?? 'public')
  const enabled = ['http:', 'https:'].includes(location.protocol)
  const fleet = emptyFleet(room)
  s.fleet = fleet

  let socket: WebSocket | null = null,
    scale: Scale,
    changed = false,
    nextTry = 0,
    nextSend = 0,
    lastRate: number | undefined,
    lastBody: Body | undefined
  function reset() {
    socket?.close()
    socket = null
    fleet.scores.clear()
    Object.assign(fleet, { status: 'offline', count: 0, callsign: '', sharing: false, peers: [] })
    changed = true
  }
  function connect() {
    scale = active().scale
    const url = new URL('/fleet', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.search = new URLSearchParams({ room: fleet.room, scale: String(scale) }).toString()
    const ws = new WebSocket(url)
    socket = ws
    fleet.status = 'connecting'
    changed = true
    ws.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (socket !== ws) return
      if (typeof data !== 'string') return
      let message
      try {
        message = readMessage(data)
      } catch {
        ws.close()
        return
      }
      const { callsign, count, pilot, age, score } = message
      if (callsign) {
        fleet.callsign = callsign
        fleet.status = 'online'
      }
      if (count) fleet.count = count
      if (score) fleet.scores.set(score.name, score.scores)
      if (pilot) {
        if (pilot.scores.some(Boolean)) fleet.scores.set(pilot.name, pilot.scores)
        else fleet.scores.delete(pilot.name)
        const i = fleet.peers.findIndex((p) => p.id === pilot.id)
        if (pilot.orbit)
          fleet.peers[i < 0 ? fleet.peers.length : i] = ship(pilot, pilot.orbit, active().bodies, age)
        else if (i >= 0) fleet.peers.splice(i, 1)
      }
      changed = true
    }
    ws.onclose = () => {
      if (socket !== ws) return
      reset()
      nextTry = performance.now() + 5000
    }
  }
  function publish(running: boolean, now: number) {
    if (socket?.readyState !== WebSocket.OPEN) return
    const flight = active()
    const f = flight.f
    const sharing =
      !!f?.orbit && !f.thrust && !f.throttle && !f.end && !f.landed && stableOrbit(f.b, measure(f))
    if (sharing !== fleet.sharing) {
      changed = true
      fleet.sharing = sharing
      nextSend = 0
      if (!sharing) socket.send('null')
    }
    if (!sharing || !f) return
    const rate = running && !document.hidden ? flight.warp : 0
    if (now < nextSend && rate === lastRate && f.b === lastBody) return
    socket.send(JSON.stringify([f.b.id, f.x, f.y, f.z, f.vx, f.vy, f.vz, rate]))
    nextSend = rate ? now + 500 : Infinity
    lastRate = rate
    lastBody = f.b
  }
  window.addEventListener('pagehide', reset)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) publish(false, performance.now())
  })
  function tick(running = !s.pause) {
    if (!enabled || !fleet.room) return false
    const now = performance.now()
    if (socket && active().scale !== scale) reset()
    if (!socket && now >= nextTry) connect()
    publish(running, now)
    const repaint = changed
    changed = false
    return repaint
  }
  tick.submit = (course: number, points: number) => {
    if (socket?.readyState !== WebSocket.OPEN) return
    const scores = fleet.scores.get(fleet.callsign) ?? Array<number>(9).fill(0)
    scores[course] = Math.max(scores[course], points)
    fleet.scores.set(fleet.callsign, scores)
    socket.send(JSON.stringify({ type: 'score', course, points }))
  }
  tick.join = (name: string) => {
    if (!enabled || typeof name !== 'string' || !slug.test(name)) return false
    if (name !== fleet.room || !socket) {
      reset()
      fleet.room = name
      connect()
    }
    return true
  }
  return tick
}
