import { coast, orbitGeometry, period } from '../flight/maneuvers.js'
import { measure, stableOrbit, tau } from '../flight/sim.js'

const slug = /^[\w-]{1,32}$/

function ship({ id, name, orbit }, bodies, age = 0) {
  const [body, x, y, z, vx, vy, vz, rate] = orbit
  const b = bodies[body]
  const seed = { b, x, y, z, vx, vy, vz }
  const path = orbitGeometry(seed)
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

export function connectFleet(s, active = () => s) {
  const room = new URLSearchParams(location.search).get('room') ?? 'public'
  const enabled = ['http:', 'https:'].includes(location.protocol)
  const fleet = {
    room: slug.test(room) ? room : '',
    count: 0,
    status: 'offline',
    callsign: '',
    sharing: false,
    peers: [],
    scores: new Map(),
  }
  s.fleet = fleet

  let socket,
    scale,
    changed = false,
    nextTry = 0,
    nextSend = 0,
    lastRate,
    lastBody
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
    url.search = new URLSearchParams({ room: fleet.room, scale })
    const ws = new WebSocket(url)
    socket = ws
    fleet.status = 'connecting'
    changed = true
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return
      const { callsign, count, pilot, age, score } = JSON.parse(data)
      if (callsign) {
        fleet.callsign = callsign
        fleet.status = 'online'
      }
      if (count) fleet.count = count
      if (score) fleet.scores.set(score.name, score.scores)
      if (pilot) {
        if (pilot.scores?.some(Boolean)) fleet.scores.set(pilot.name, pilot.scores)
        else fleet.scores.delete(pilot.name)
        const i = fleet.peers.findIndex((p) => p.id === pilot.id)
        if (pilot.orbit) fleet.peers[i < 0 ? fleet.peers.length : i] = ship(pilot, active().bodies, age)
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
  function publish(running, now) {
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
    if (!sharing) return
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
  tick.submit = (course, points) => {
    if (socket?.readyState !== WebSocket.OPEN) return
    const scores = fleet.scores.get(fleet.callsign) ?? Array(9).fill(0)
    scores[course] = Math.max(scores[course], points)
    fleet.scores.set(fleet.callsign, scores)
    socket.send(JSON.stringify({ type: 'score', course, points }))
  }
  tick.join = (name) => {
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
