import { WebSocketServer } from 'ws'
import { measure, stableOrbit, system } from '../src/flight/sim.js'

const systems = new Map([0.65, 1, 1.25, 'full'].map((scale) => [String(scale), system(scale)]))
const prefixes = ['Atlas', 'Nova', 'Lyra', 'Vega', 'Juno', 'Orion', 'Luna', 'Astra']

function validOrbit(values, bodies) {
  if (!Array.isArray(values) || values.length !== 8 || !values.every(Number.isFinite)) return false
  const [body, x, y, z, vx, vy, vz, rate] = values
  const b = bodies[body]
  if (!b || rate < 0 || rate > 1e10) return false
  const m = measure({ b, x, y, z, vx, vy, vz })
  return stableOrbit(b, m) && m.ap < 1e14 && m.e < 1
}

function send(socket, data) {
  if (socket.bufferedAmount > 65536) socket.terminate()
  else socket.send(JSON.stringify(data))
}

export function serveFleet(server) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 512 })
  const rooms = new Map()
  let serial = 0
  server.on('upgrade', (request, socket, head) => {
    if (!request.url.startsWith('/fleet?')) return
    const { origin, host } = request.headers
    const query = new URLSearchParams(request.url.slice(7))
    const name = query.get('room')
    const scale = query.get('scale')
    const key = name + ':' + scale
    if (
      (origin !== 'http://' + host && origin !== 'https://' + host) ||
      !name ||
      !/^[\w-]{1,32}$/.test(name) ||
      !systems.has(scale) ||
      rooms.get(key)?.size >= 32
    )
      return socket.destroy()

    sockets.handleUpgrade(request, socket, head, (ws) => {
      const room = rooms.get(key) ?? new Map()
      rooms.set(key, room)
      const prefix = prefixes[serial % prefixes.length]
      const number = Math.floor(serial / prefixes.length) + 1
      const pilot = {
        id: 'pilot-' + ++serial,
        name: prefix + ' ' + String(number).padStart(2, '0'),
        orbit: null,
      }
      const scores = Array(9).fill(0)
      pilot.scores = scores
      function broadcast(data) {
        for (const other of room.keys()) if (ws !== other) send(other, data)
      }
      ws.alive = true
      ws.on('pong', () => (ws.alive = true))
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        room.delete(ws)
        if (!room.size) rooms.delete(key)
        else broadcast({ count: room.size, pilot: { ...pilot, orbit: null, scores: [] } })
      })
      room.set(ws, pilot)
      send(ws, { callsign: pilot.name, count: room.size })
      for (const other of room.values()) {
        if (other.orbit || other.scores.some(Boolean))
          send(ws, { pilot: other, age: performance.now() - other.received })
      }
      broadcast({ count: room.size })

      let since = Date.now(),
        updates = 0
      ws.on('message', (data, binary) => {
        if (Date.now() - since >= 1000) {
          updates = 0
          since = Date.now()
        }
        if (binary || ++updates > 16) return ws.close(1008)
        let orbit
        try {
          orbit = JSON.parse(data)
        } catch {
          return ws.close(1007)
        }
        if (orbit?.type === 'score') {
          const { course, points } = orbit
          if (
            !Number.isInteger(course) ||
            course < 0 ||
            course >= scores.length ||
            !Number.isInteger(points) ||
            points < 1 ||
            points > 100
          )
            return ws.close(1008)
          if (points > scores[course]) {
            scores[course] = points
            broadcast({ score: { name: pilot.name, scores } })
          }
          return
        }
        if (orbit !== null && !validOrbit(orbit, systems.get(scale))) return ws.close(1008)
        pilot.orbit = orbit
        pilot.received = performance.now()
        broadcast({ pilot })
      })
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 15000)
  heartbeat.unref()
  server.once('close', () => clearInterval(heartbeat))
}
