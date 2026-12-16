import { render as mount } from 'preact'
import { is } from 'valibot'
import type { Host, Send } from '../app/controllers.ts'
import { modal } from '../app/markup.ts'
import { createSession } from '../flight/session.ts'
import { orbitGeometry, period } from '../flight/maneuvers.ts'
import { tau } from '../flight/sim.ts'
import { complete, design } from '../vehicle/parts.ts'
import { Atlas } from '../atlas/index.tsx'
import { Panel, type PanelProps } from './panel.tsx'
import { packet, speeds, type Room, type AtlasFlight } from './types.ts'

export function worldClient({
  s,
  runtime,
  render,
  paint,
  save,
  action,
  notify,
}: Host<'s' | 'runtime' | 'render' | 'paint' | 'save' | 'action' | 'notify'>) {
  const root = document.createElement('div')
  root.id = 'world-overlay'
  document.body.append(root)
  const panels = document.querySelectorAll<HTMLElement>('body > header, body > main')
  const props: PanelProps = {
    me: '',
    name: '',
    worlds: [],
    code: location.hash.slice(1),
    error: '',
    disconnected: false,
    busy: false,
    act,
  }
  let atlas: AtlasFlight[] | undefined,
    shipId: string | undefined,
    visible = true
  let previousBearing: number | undefined
  function update() {
    root.hidden = !visible
    s.worldPanel = visible
    for (const panel of panels) panel.inert = visible
    if (!visible) return mount(null, root)
    if (modal.open) modal.close()
    if (atlas && !props.busy)
      return mount(
        <Atlas
          flights={atlas}
          onClose={() => {
            atlas = undefined
            update()
          }}
        />,
        root,
      )
    mount(<Panel {...props} />, root)
  }
  function show() {
    visible = true
    update()
  }
  document.addEventListener('keydown', (event) => {
    if (!visible) return
    event.stopImmediatePropagation()
    if (event.key === 'Escape' && props.room && !atlas) act('close')
  })
  function fail(message: string) {
    props.busy = false
    atlas = undefined
    props.error = message
    if (visible) update()
    else notify(message)
  }
  const url = new URL('/worlds', location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  function post(type: string, data?: Record<string, unknown>) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...data, type }))
  }
  function act(type: string, data?: Record<string, unknown>) {
    props.error = ''
    if (type === 'local') return location.assign(location.pathname)
    if (type === 'restore') {
      const key = String(data?.key)
      if (!/^[0-9a-f]{64}$/.test(key)) return fail('Expected a 64-character pilot key.')
      if (!confirm('Replace the current pilot key in this browser? Save your existing key first.')) return
      return post('restore', { key })
    }
    if (['assembly', 'map', 'close'].includes(type)) {
      if (!props.room) return
      visible = false
      update()
      if (type !== 'close') action(type === 'assembly' ? 'build' : 'map')
      else render()
      return
    }
    if (type === 'atlas') {
      if (props.busy) return
      props.busy = true
      atlas = []
      update()
    }
    post(type, data)
  }
  function synchronize(r: Room) {
    const mine = r.ships.find((ship) => ship.pilot === props.me)
    const changing = mine?.id !== shipId
    const entering = props.room?.id !== r.id
    const wasLost = s.f?.end
    if (r.request && props.room?.request !== r.request && !visible) notify(r.request)
    if (r.paused !== props.room?.paused && r.owner !== props.me && !visible)
      notify(r.paused ? 'Host paused the world' : 'Host resumed the world')
    props.room = r
    shipId = mine?.id
    if (changing || entering) {
      modal.close()
      delete s.evaMenu
      Object.assign(s, {
        clean: false,
        editingNode: false,
        objectId: null,
        director: false,
        showStages: false,
        zoom: 1,
      })
      if (runtime.workshop) {
        Object.assign(s, runtime.workshop)
        runtime.workshop = null
      }
      if (mine) {
        runtime.workshop = {
          config: s.config,
          name: s.name,
          site: s.site,
          scale: s.scale,
          rotation: s.rotation,
          offset: s.offset,
        }
        s.view = 'pad'
      } else s.view = complete(s.config) ? 'pad' : 'build'
      Object.assign(s.camera, { zoom: 1, azimuth: 0, tilt: 0 })
    }
    const incoming = createSession({ epoch: r.time, rotation: true, checkpoint: r.checkpoint })
    if (!changing && s.f && incoming.state.f) {
      if (s.f.walk && incoming.state.f.walk)
        incoming.state.f.walk = Object.assign(s.f.walk, incoming.state.f.walk)
      // Keep the object held by keyboard controls stable across authoritative updates.
      for (const key of Object.keys(s.f)) if (!(key in incoming.state.f)) Reflect.deleteProperty(s.f, key)
      incoming.state.f = Object.assign(s.f, incoming.state.f)
    }
    runtime.session = incoming
    if (mine && s.f) {
      s.name = mine.name
      s.site = s.f.origin
      s.config = s.f.config
      s.explorer = mine.crew
      if (s.f.eva && s.f.walk && previousBearing !== s.camera.azimuth) {
        previousBearing = s.camera.azimuth
        post('control', { ship: shipId, command: 'bearing', value: previousBearing })
      }
      if (!wasLost && s.f.end) {
        notify(s.f.end)
        show()
      }
    }
    s.previewRate = s.previewTime = 0
    s.traffic = []
    s.owned = []
    const pilots = r.pilots.filter((p) => p.online)
    Object.assign(s.fleet, {
      status: 'online',
      callsign: r.name,
      count: pilots.length,
      sharing: !!mine,
      room: r.id,
    })
    s.fleet.peers = r.ships
      .filter((ship) => ship !== mine && !['lost', 'retired'].includes(ship.status))
      .map((ship) => {
        const b = s.bodies[ship.body]
        const [x, y, z, vx, vy, vz] = ship.vector
        const state = { b, x, y, z, vx, vy, vz }
        const path = ship.status === 'orbit' ? orbitGeometry(state) : undefined
        const name = r.pilots.find((p) => p.id === ship.pilot)?.name
        return {
          b,
          kind: 'pilot',
          id: ship.id,
          name: name ? ship.name + ' · ' + name : ship.name,
          rate: r.effective,
          duration: path ? period(state) : Infinity,
          vertices: path ? Array.from({ length: 97 }, (_, i) => path.point((i * tau) / 96)) : [],
          at: () => state,
        }
      })
    if (changing || entering) {
      if (entering || !mine) show()
      else if (!visible && r.paused)
        notify(r.owner === props.me ? 'World paused · Press P to resume' : 'World paused by the host')
      render()
    } else if (!visible && (s.f || s.view === 'map')) {
      paint()
      runtime.dirty = true
    }
    if (visible && !atlas) update()
  }
  socket.onopen = () => {
    try {
      let key = localStorage.getItem('apogee-pilot')
      if (!key) {
        key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join('')
        localStorage.setItem('apogee-pilot', key)
      }
      post('login', { key })
    } catch {
      fail('Enable browser storage to keep a pilot key.')
    }
  }
  socket.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data !== 'string') return
    const msg: unknown = JSON.parse(event.data)
    if (!is(packet, msg)) return fail('Unsupported world data. Check the game server version.')
    switch (msg.type) {
      case 'error':
        return fail(msg.message)
      case 'restore':
        localStorage.setItem('apogee-pilot', msg.key)
        return location.reload()
      case 'lobby':
        Object.assign(props, { me: msg.me, name: msg.name, worlds: msg.worlds, room: undefined, busy: false })
        atlas = undefined
        return show()
      case 'room':
        if (props.code) {
          props.code = ''
          history.replaceState(null, '', location.pathname + '?worlds')
        }
        return synchronize(msg.room)
      case 'blueprint':
        s.blueprints.unshift({ config: design(msg.config), name: msg.name, pilot: 'manual' })
        save()
        props.error = 'Blueprint saved in Flight plan. Open it in any of your worlds.'
        return update()
      case 'atlas':
        if (!atlas) return
        atlas.push(...msg.flights)
        if (msg.cursor) return post('atlas', { cursor: msg.cursor })
        props.busy = false
        return update()
    }
  }
  socket.onclose = () => {
    props.disconnected = true
    props.room = undefined
    visible = true
    fail('Connection closed. The server may be full or unavailable. Reconnect to reopen your world.')
  }
  const send: Send = (...[command, value]) => {
    const r = props.room
    if (!r) return false
    if (command === 'launch' && value && typeof value === 'object' && 'config' in value) {
      post('launch', { ...value, name: s.name, crew: s.explorer })
    } else if (command === 'pause' || command === 'warp') {
      const i = speeds.indexOf(r.rate)
      const rate =
        command === 'pause'
          ? r.paused
            ? r.rate
            : 0
          : value === 1
            ? 1
            : value === 'down'
              ? (speeds[i - 1] ?? 1)
              : (speeds[i + 1] ?? (value === 'up' ? r.rate : 1))
      if (r.owner !== props.me) notify('Time change requested from the host')
      post(r.owner === props.me ? 'clock' : 'request', { rate })
    } else if (shipId) post('control', { ship: shipId, command, value })
    else return false
    return true
  }
  update()
  return { show, send }
}
