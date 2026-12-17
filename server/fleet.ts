import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { isOrbit, type Orbit, type Pilot, type RelayMessage } from '../src/fleet/protocol.ts'
import { WebSocketServer, type WebSocket } from 'ws'
import { measure, stableOrbit, system } from '../src/flight/sim.ts'

type Room = Map<WebSocket, Pilot>
const systems = new Map(([0.65, 1, 1.25, 'full'] as const).map((scale) => [String(scale), system(scale)]))
const prefixes = ['Atlas', 'Nova', 'Lyra', 'Vega', 'Juno', 'Orion', 'Luna', 'Astra']
const decoder = new TextDecoder()

function validOrbit(values: unknown, bodies: ReturnType<typeof system>): values is Orbit {
  if (!isOrbit(values)) return false
  const [body, x, y, z, vx, vy, vz, rate] = values
  const b = bodies[body]
  if (!b || rate < 0 || rate > 1e10) return false
  const m = measure({ b, x, y, z, vx, vy, vz })
  return stableOrbit(b, m) && m.ap < 1e14 && m.e < 1
}

function send(socket: WebSocket, data: RelayMessage) {
  if (socket.bufferedAmount > 65536) socket.terminate()
  else socket.send(JSON.stringify(data))
}

interface UpgradeServer {
  on(event: 'upgrade', listener: (request: IncomingMessage, socket: Duplex, head: Buffer) => void): unknown
  once(event: 'close', listener: () => void): unknown
}
export function serveFleet(
  server: UpgradeServer,
  authorize: 'local' | ((request: IncomingMessage) => AbortSignal | undefined),
  failed?: (error: Error) => void,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 512 })
  const rooms = new Map<string, Room>()
  const alive = new WeakSet<WebSocket>()
  let serial = 0
  server.on('upgrade', (request, socket, head) => {
    if (!request.url?.startsWith('/fleet?')) return
    const session = authorize === 'local' ? undefined : authorize(request)
    if (authorize !== 'local' && (!session || session.aborted)) return socket.destroy()
    const { origin, host } = request.headers
    const query = new URLSearchParams(request.url.slice(7))
    const name = query.get('room')
    const scale = query.get('scale')
    const bodies = scale ? systems.get(scale) : undefined
    const key = name + ':' + scale
    if (
      (origin !== 'http://' + host && origin !== 'https://' + host) ||
      !name ||
      !/^[\w-]{1,32}$/.test(name) ||
      !bodies ||
      (rooms.get(key)?.size ?? 0) >= 32
    )
      return socket.destroy()

    sockets.handleUpgrade(request, socket, head, (ws) => {
      const disconnect = () => ws.terminate()
      session?.addEventListener('abort', disconnect, { once: true })
      const room = rooms.get(key) ?? new Map<WebSocket, Pilot>()
      rooms.set(key, room)
      const prefix = prefixes[serial % prefixes.length]
      const number = Math.floor(serial / prefixes.length) + 1
      const scores = Array<number>(9).fill(0)
      const pilot: Pilot = {
        scores,
        id: 'pilot-' + ++serial,
        name: prefix + ' ' + String(number).padStart(2, '0'),
        orbit: null,
      }
      function broadcast(data: RelayMessage) {
        for (const other of room.keys()) if (ws !== other) send(other, data)
      }
      alive.add(ws)
      ws.on('pong', () => alive.add(ws))
      ws.on('error', (error) => {
        // Losing a connection is routine. A malformed frame means one side has a bug.
        if (!('code' in error) || (error.code !== 'ECONNRESET' && error.code !== 'EPIPE')) failed?.(error)
        ws.terminate()
      })
      ws.on('close', () => {
        session?.removeEventListener('abort', disconnect)
        room.delete(ws)
        if (!room.size) rooms.delete(key)
        else broadcast({ count: room.size, pilot: { ...pilot, orbit: null, scores: [] } })
      })
      room.set(ws, pilot)
      send(ws, { callsign: pilot.name, count: room.size })
      for (const other of room.values()) {
        if (other.orbit || other.scores.some(Boolean))
          send(ws, {
            pilot: other,
            age: other.received === undefined ? 0 : performance.now() - other.received,
          })
      }
      broadcast({ count: room.size })

      // Name the kind of rejection. The message itself stays out of the report.
      function reject(code: number, name: string) {
        const error = new Error()
        error.name = name
        failed?.(error)
        ws.close(code)
      }
      let since = Date.now(),
        updates = 0
      ws.on('message', (data, binary) => {
        if (Date.now() - since >= 1000) {
          updates = 0
          since = Date.now()
        }
        if (binary || ++updates > 16) return reject(1008, 'UnexpectedFleetMessage')
        let orbit: unknown
        try {
          const bytes = Array.isArray(data) ? Buffer.concat(data) : data
          orbit = JSON.parse(decoder.decode(bytes))
        } catch {
          return reject(1007, 'InvalidFleetJson')
        }
        if (
          typeof orbit === 'object' &&
          orbit &&
          'type' in orbit &&
          orbit.type === 'score' &&
          'course' in orbit &&
          'points' in orbit
        ) {
          const { course, points } = orbit
          if (
            typeof course !== 'number' ||
            !Number.isInteger(course) ||
            course < 0 ||
            course >= scores.length ||
            typeof points !== 'number' ||
            !Number.isInteger(points) ||
            points < 1 ||
            points > 100
          )
            return reject(1008, 'InvalidFleetScore')
          if (points > scores[course]) {
            scores[course] = points
            broadcast({ score: { name: pilot.name, scores } })
          }
          return
        }
        if (orbit !== null && !validOrbit(orbit, bodies)) return reject(1008, 'InvalidFleetOrbit')
        pilot.orbit = orbit
        pilot.received = performance.now()
        broadcast({ pilot })
      })
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate()
      else {
        alive.delete(ws)
        ws.ping()
      }
    }
  }, 15000)
  heartbeat.unref()
  server.once('close', () => clearInterval(heartbeat))
}
