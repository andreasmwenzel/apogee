import { createHash } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { integer, record } from '../src/validation.ts'
import type { UpgradeServer } from './fleet.ts'
import { archive } from './archive.ts'
import { label, openWorld, type ActiveWorld, type Client } from './world.ts'

export function serveWorlds(
  server: UpgradeServer,
  path?: string,
  limit = Number(process.env.APOGEE_PLAYERS ?? 20),
  capacity = Number(process.env.APOGEE_ROOM_SIZE ?? 4),
) {
  if (![limit, capacity].every((n) => Number.isSafeInteger(n) && n > 0))
    throw Error('Invalid player or room limit')
  const db = archive(path)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 })
  const alive = new WeakSet<WebSocket>()
  const active = new Map<string, ActiveWorld>()
  const playing = new Map<Client, ActiveWorld>()
  const lobby = (c: Client) =>
    c.send({ type: 'lobby', me: c.id, name: db.identify(c.id), worlds: db.worlds(c.id) })
  function exit(c: Client) {
    const world = playing.get(c)
    if (!world) return
    playing.delete(c)
    try {
      world.leave(c)
    } catch (error) {
      console.error('Could not save on disconnect', error)
      world.suspend()
    }
    if (!world.clients.size) active.delete(world.info.id)
  }
  function evict(c: Client) {
    exit(c)
    lobby(c)
    c.send({ type: 'error', message: 'The host closed your session.' })
  }
  function handle(c: Client, m: Record<string, unknown>) {
    const current = playing.get(c)
    if (!c.id) {
      if (m.type !== 'login' || typeof m.key !== 'string' || !/^[0-9a-f]{64}$/.test(m.key))
        return 'Use your pilot key.'
      c.id = createHash('sha256').update(m.key).digest('hex')
      lobby(c)
      return
    }
    if (m.type === 'restore' && !current && typeof m.key === 'string' && /^[0-9a-f]{64}$/.test(m.key)) {
      if (!db.identify(createHash('sha256').update(m.key).digest('hex')))
        return 'No pilot found for that key on this server.'
      c.send({ type: 'restore', key: m.key })
      return
    }
    if (m.type === 'name' && !current) {
      db.identify(c.id, label(m.name, 'Pilot'))
      lobby(c)
      return
    }
    if (!db.identify(c.id)) return 'Choose a callsign first.'
    if (m.type === 'leave') {
      exit(c)
      lobby(c)
      return
    }
    if (m.type === 'atlas') {
      if (!m.cursor) current?.persist()
      const data = db.atlas(
        c.id,
        current?.info.id ?? '',
        integer(m.cursor) && m.cursor > 0 ? m.cursor : Number.MAX_SAFE_INTEGER,
      )
      c.send({ type: 'atlas', ...data })
      return
    }
    if (current) {
      if (m.type === 'branch' && current.info.owner === c.id && typeof m.save === 'string') {
        if (!current.branch(m.save, label(m.name, current.info.name + ' · Branch')))
          return 'Checkpoint no longer available.'
        exit(c)
        lobby(c)
        return
      }
      return current.command(c, m)
    }
    let world: ActiveWorld | undefined
    if (m.type === 'join' && typeof m.code === 'string')
      world = [...active.values()].find((w) => w.accepts(String(m.code)))
    if (m.type === 'create' || m.type === 'open') {
      const id = m.type === 'create' ? db.create(c.id, label(m.name, 'New world'), Date.now() / 1000) : m.id
      const info = db.worlds(c.id).find((w) => w.id === id)
      if (info) {
        world = active.get(info.id)
        if (!world && info.owner === c.id) world = openWorld(db, info, capacity, evict)
      }
    }
    if (!world) return 'World unavailable. Check the invite and ask the host to start hosting.'
    // The same pilot key can reclaim a session after a silent network loss.
    for (const old of world.clients)
      if (old.id === c.id) {
        world.clients.delete(old)
        playing.delete(old)
        old.send({ type: 'error', message: 'You opened this world on another connection.' })
        lobby(old)
        world.reconnect(c)
        playing.set(c, world)
        return
      }
    const error = world.enter(c, m.code)
    if (error) return error
    active.set(world.info.id, world)
    playing.set(c, world)
  }
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/worlds') return
    const { origin, host } = request.headers
    if ((origin !== 'https://' + host && origin !== 'http://' + host) || sockets.clients.size >= limit)
      return socket.destroy()
    sockets.handleUpgrade(request, socket, head, (ws) => {
      alive.add(ws)
      const c: Client = {
        id: '',
        send(packet) {
          if (ws.readyState !== WebSocket.OPEN) return
          if (ws.bufferedAmount > 4 * 1024 * 1024) return ws.terminate()
          ws.send(JSON.stringify(packet))
        },
      }
      ws.on('pong', () => alive.add(ws))
      ws.on('error', () => ws.terminate())
      ws.on('close', () => exit(c))
      let start = Date.now(),
        count = 0,
        writes = 0
      ws.on('message', (data, binary) => {
        if (Date.now() - start >= 1000) {
          count = writes = 0
          start = Date.now()
        }
        if (binary || ++count > 180) return ws.close(1008)
        try {
          const message: unknown = JSON.parse(
            new TextDecoder().decode(Array.isArray(data) ? Buffer.concat(data) : data),
          )
          if (!record(message)) return ws.close(1007)
          if (message.type !== 'control' && message.type !== 'atlas' && ++writes > 24) return ws.close(1008)
          const error = handle(c, message)
          if (error) c.send({ type: 'error', message: error })
        } catch (error) {
          console.error('World command failed', error)
          ws.close(1011)
        }
      })
    })
  })
  let last = performance.now(),
    credit = 0,
    ticks = 0
  const timer = setInterval(() => {
    const now = performance.now()
    credit += Math.min(15, (now - last) * 0.06)
    last = now
    while (credit >= 1) {
      credit--
      ticks++
      for (const world of active.values()) {
        try {
          world.tick()
          if (ticks % 120 === 0) world.flush()
          if (ticks % 4 === 0) world.publish()
        } catch (error) {
          console.error('Could not advance or save world', error)
          world.suspend()
        }
      }
    }
  }, 16)
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate()
      else {
        alive.delete(ws)
        ws.ping()
      }
    }
  }, 2500)
  timer.unref()
  heartbeat.unref()
  let closed = false
  function close() {
    if (closed) return
    closed = true
    clearInterval(timer)
    clearInterval(heartbeat)
    for (const c of playing.keys()) exit(c)
    for (const ws of sockets.clients) ws.terminate()
    db.close()
  }
  server.once('close', close)
  return close
}
