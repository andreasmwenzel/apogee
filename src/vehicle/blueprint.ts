import { record } from '../validation.ts'
import { connect, tankPorts } from './plumbing.ts'
import { setTankFill } from './inspection.ts'
import { partById } from './catalog.ts'
import { emptyDesign, launchDesign, type Design } from './parts.ts'
import {
  exceedsReach,
  hardware,
  mountId,
  partOf,
  place,
  problem,
  radial,
  separatorOf,
  spine,
  type Point,
} from './assembly.ts'

// A recipe can install more recipes. Only explicitly bound ports are visible
// from the parent. Local handles become instance/part in the parent.
export type Subassembly = (craft: Spacecraft) => void

type Socket = { host: number; branch?: number }
type Mount = { copies?: number } & ({ at: number; angle: number } | { at?: never; angle?: never })

// Append-only so existing handles stay valid. Installing a branch on a separator
// keeps the same side index in place(). Names are local to this construction.
export class Spacecraft {
  #config = emptyDesign()
  #sockets = new Map<string, Socket | null>()

  install(instance: string, assemble: Subassembly, ports: Record<string, string> = {}) {
    if (!instance.trim() || instance.includes('/') || this.#sockets.has(instance))
      throw Error('Expected a unique subassembly name: ' + instance)
    const child = new Spacecraft()
    child.#config = structuredClone(this.#config)
    const bindings = new Map(Object.entries(ports))
    const used = new Set<string>()
    for (const [local, parent] of bindings) {
      const socket = this.#sockets.get(parent)
      if (!local.trim() || local.includes('/') || !socket || used.has(parent))
        throw Error('Invalid port: ' + local)
      used.add(parent)
      child.#sockets.set(local, socket)
    }
    assemble(child)
    // Commit only after every operation has succeeded, including nested installs.
    const next = new Map(this.#sockets)
    next.set(instance, null)
    for (const [name, socket] of child.#sockets) {
      next.set(bindings.get(name) ?? instance + '/' + name, socket)
    }
    this.#sockets = next
    this.#config = child.#config
    return this
  }

  #add(name: string, id: string, point: Point, copies = 1) {
    if (!name.trim() || name.includes('/') || this.#sockets.has(name))
      throw Error('Expected a unique part name: ' + name)
    const part = partById(id)
    if (!part) throw Error('Unknown part: ' + id)
    const next = place(this.#config, part, point, copies)
    // The editor can replace hardware. An attachment must actually add a part.
    if (
      !next ||
      exceedsReach(this.#config, next) ||
      hardware(next).length !== hardware(this.#config).length + 1
    )
      throw Error('Cannot attach ' + id + ' as ' + name)
    this.#config = next
    return next.nodes
  }

  stack(name: string, id: string) {
    const host = spine(this.#config).length
    this.#add(name, id, { insert: host })
    this.#sockets.set(name, { host })
    return this
  }

  attach(name: string, id: string, to: string, mount?: Mount) {
    const socket = this.#sockets.get(to)
    if (!socket) throw Error('Unknown attachment: ' + to)
    const { host, branch } = socket
    const row = spine(this.#config)[host]
    const side = branch == null ? undefined : row.sides[branch]
    const part = partById(id)
    const copies = mount?.copies ?? 1
    if (![1, 2, 4].includes(copies)) throw Error('Invalid symmetry')
    let point: Point = socket
    if (mount?.at !== undefined) {
      const { at, angle } = mount
      if (!Number.isFinite(angle) || !Number.isFinite(at) || at < 0 || at > 1)
        throw Error('Invalid surface mount')
      if ((side && !radial(side)) || part?.slot === 'chute' || (part?.slot === 'separator' && !part.radial))
        throw Error('Invalid surface socket')
      if (side && mount.copies != null && copies !== side.copies)
        throw Error('Symmetry is inherited from the parent')
      point = { host, angle, at, onRadial: !!side }
    } else if (mount && (mount.angle !== undefined || part?.slot !== 'chute'))
      throw Error('Expected a surface position')
    if (side && part?.slot === 'chute') throw Error('Attach a parachute to a pod')
    const nodes = this.#add(name, id, point, mount?.copies)
    const added = nodes[host].sides.length > row.sides.length
    if (added) this.#sockets.set(name, { host, branch: row.sides.length })
    else if (side?.slot === 'separator') {
      this.#sockets.set(to, null)
      this.#sockets.set(name, socket)
    } else this.#sockets.set(name, null)
    return this
  }

  #tank(name: string, copy: number) {
    const socket = this.#sockets.get(name)
    if (!socket) throw Error('Unknown tank: ' + name)
    const index = tankPorts(spine(this.#config)).findIndex(
      (p) => p.i === socket.host && p.j === (socket.branch ?? -1) && p.copy === copy,
    )
    if (index < 0) throw Error('Unknown tank or copy: ' + name)
    return {
      index,
      key: socket.branch == null ? String(socket.host) : mountId(socket.host, socket.branch, copy),
    }
  }

  fill(name: string, percent: number, copy?: number) {
    const tank = this.#tank(name, copy ?? 0)
    const next = setTankFill(this.#config, tank.key, percent, copy == null)
    if (!next) throw Error('Invalid tank fill')
    this.#config = next
    return this
  }

  pump(from: string, to: string, copies?: [number, number]) {
    const source = this.#tank(from, copies?.[0] ?? 0)
    const target = this.#tank(to, copies?.[1] ?? 0)
    const next = connect(this.#config, spine(this.#config), source.index, target.index, !copies)
    if (!next || exceedsReach(this.#config, next)) throw Error('Invalid pump connection or out of reach')
    this.#config = next
    return this
  }

  build(): Design {
    const result = launchDesign(this.#config)
    if (!result) throw Error(problem(this.#config) ?? 'Invalid spacecraft')
    return result
  }
}

// Replay in canonical order, including hardware that was originally fitted
// before its separator. A save loader can repair incomplete input. An imported
// blueprint must instead reject any change to its inventory or routing.
function validate(input: unknown) {
  const config = launchDesign(input)
  if (!config || !config.nodes || !config.joints || exceedsReach(emptyDesign(), config))
    throw Error('Invalid assembly')
  const ports = tankPorts(config.nodes)
  if (new Set(ports.map((p) => p.id)).size !== ports.length) throw Error('Duplicate tank port')
  const craft = new Spacecraft()
  for (const [i, row] of config.nodes.entries()) {
    const key = String(i)
    craft.stack(key, partOf(row).id)
    if (row.separator != null) craft.attach(key + '-joint', separatorOf(row)?.id ?? '', key)
    let parent = key
    for (const [j, m] of row.sides.entries()) {
      const name = key + '-' + j
      craft.attach(
        name,
        partOf(m).id,
        m.onRadial ? parent : key,
        m.slot === 'chute' ? { copies: m.copies } : m,
      )
      if (radial(m)) {
        parent = name
        craft.attach(name + '-joint', separatorOf(m)?.id ?? '', name)
        if (m.engine != null)
          craft.attach(name + '-engine', partOf({ slot: 'engine', index: m.engine }).id, name)
      }
    }
  }
  craft.build()
  return config
}

const format = 'apogee/1'
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    record(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  )
}

function validName(name: unknown): name is string {
  return typeof name === 'string' && !!name.trim() && name.length <= 80
}

export function writeBlueprint(name: string, design: Design) {
  if (!validName(name)) throw Error('Invalid blueprint name')
  const config = validate(design)
  return JSON.stringify({ format, name, config, parts: hardware(config).map((p) => p.id) }, null, 2)
}

export function readBlueprint(text: string) {
  const data: unknown = JSON.parse(text)
  if (!record(data) || data.format !== format || !validName(data.name)) throw Error('Invalid blueprint')
  const config = validate(data.config)
  if (
    canonical(config) !== canonical(data.config) ||
    canonical(data.parts) !== canonical(hardware(config).map((p) => p.id))
  )
    throw Error('Blueprint changed during import')
  return { name: data.name, config }
}
