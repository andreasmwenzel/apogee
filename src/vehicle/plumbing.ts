import type { Design, StackNode } from './parts.ts'
import type { Stage } from './assembly.ts'
import { parts } from './catalog.ts'
import { record, list, integer } from '../validation.ts'

export interface Pipe {
  from: number
  to: number
}
export interface Reservoir {
  id: number
  full: number
  fuel: number
  outlets: number[]
}
export const fuelPump = { dry: 25, rate: 200, reach: 6 }

// A mount keeps its number when inserted above, moved or reloaded. Reserve
// four adjacent addresses so a rotated set never depends on screen position.
export function tankPorts(nodes: StackNode[]) {
  return nodes.flatMap((node, i) => {
    if (node.slot !== 'tank' && node.slot !== 'upper') return []
    const group = node.tankId ?? -(2 * i + 1)
    const p = parts[node.slot][node.index]
    return [
      { id: group * 4, i, j: -1, copy: 0, copies: 1, name: p.name, full: p.fuel },
      ...node.sides.flatMap((m, j) => {
        if (m.slot !== 'tank') return []
        const tank = parts.tank[m.index]
        return Array.from({ length: m.copies }, (_, copy) => ({
          id: (m.tankId ?? -(2 * i + 2)) * 4 + copy,
          i,
          j,
          copy,
          copies: m.copies,
          name: tank.name,
          full: tank.fuel,
        }))
      }),
    ]
  })
}
export type Port = ReturnType<typeof tankPorts>[number]

export function routes(ports: Port[], from: number, to: number, mirror: boolean) {
  const a = ports[from],
    b = ports[to]
  if (!a || !b || from === to) return []
  // On a four-way ring, duplicate an adjacent pair across the axis.
  // Rotating by one would turn every recipient into another donor.
  if (mirror && a.copies > 1 && b.copies > 1) {
    if (a.copies !== 4 || (a.copy - b.copy) % 2 === 0) return []
    return [
      { from, to },
      { from: from - a.copy + ((a.copy + 2) % 4), to: to - b.copy + ((b.copy + 2) % 4) },
    ]
  }
  const copies = mirror ? Math.max(a.copies, b.copies) : 1
  return Array.from({ length: copies }, (_, k) => ({
    from: from - a.copy + ((a.copy + k) % a.copies),
    to: to - b.copy + ((b.copy + k) % b.copies),
  }))
}

export function matchingPipes(ports: Port[], pipes: Pipe[], index: number) {
  const pipe = pipes[index]
  if (!pipe) return []
  const from = ports.findIndex((p) => p.id === pipe.from)
  const to = ports.findIndex((p) => p.id === pipe.to)
  const peers = routes(ports, from, to, true)
  return pipes.filter(
    (p) => p === pipe || peers.some((pair) => ports[pair.from].id === p.from && ports[pair.to].id === p.to),
  )
}

export function restorePipes(nodes: StackNode[], value: unknown) {
  if (!list(value)) return []
  const valid = new Set(
    tankPorts(nodes)
      .map((p) => p.id)
      .filter((id) => id >= 0),
  )
  const result: Pipe[] = []
  for (const link of value) {
    if (!record(link) || !integer(link.from) || !integer(link.to)) continue
    const { from, to } = link
    if (from === to || !valid.has(from) || !valid.has(to)) continue
    if (result.some((p) => (p.from === from && p.to === to) || (p.to === from && p.from === to))) continue
    result.push({ from, to })
  }
  return result
}

export function connect(config: Design, nodes: StackNode[], from: number, to: number, mirror: boolean) {
  const next = structuredClone(nodes)
  const ports = tankPorts(next)
  const links = routes(ports, from, to, mirror)
  if (!links.length) return
  let id = Math.max(0, ...ports.map((p) => Math.floor(p.id / 4))) + 1
  for (const p of ports) {
    const mount = p.j < 0 ? next[p.i] : next[p.i].sides[p.j]
    mount.tankId ??= id++
    p.id = mount.tankId * 4 + p.copy
  }
  const existing = config.pipes ?? []
  const additions = links.map(({ from, to }) => ({ from: ports[from].id, to: ports[to].id }))
  const pipes = restorePipes(next, [...existing, ...additions])
  if (pipes.length !== existing.length + additions.length) return
  return { ...config, joints: true, nodes: next, pipes }
}

// Preview a previous grouped mount as individual links. Opening the tool
// must not modify the blueprint or push an undo entry.
export function routingDesign(config: Design, nodes: StackNode[]) {
  if (!nodes.some((n) => n.sides.some((m) => m.pump))) return config
  const next = structuredClone(nodes)
  const ports = tankPorts(next)
  const side = ports.findIndex((p) => p.j >= 0)
  if (side < 0) return config
  const { i, j } = ports[side]
  const mount = next[i].sides[j]
  const core = ports.findIndex((p) => p.i === i && p.j < 0)
  const inward = mount.pump === 'inward'
  delete mount.pump
  return connect(config, next, inward ? side : core, inward ? core : side, true) ?? config
}

export function attachPipes(config: Design, nodes: StackNode[], stack: Stage[], ranks: number[]) {
  const pipes = restorePipes(nodes, config.pipes)
  if (!pipes.length) return
  for (const port of tankPorts(nodes)) {
    const stage = port.j < 0 ? stack[stack.length - ranks[port.i]] : stack[0]
    if (!stage) continue
    const outlets = pipes.filter((p) => p.from === port.id).map((p) => p.to)
    stage.tanks ??= []
    stage.tanks.push({ id: port.id, full: port.full, fuel: (port.full * stage.fuel) / stage.full, outlets })
    stage.dry += outlets.length * fuelPump.dry
  }
}
