import type { Released } from '../flight/separation.ts'
import type { Flight } from '../flight/sim.ts'
import type { Design } from '../vehicle/parts.ts'

export interface Fragment {
  mount?: { x: number; y: number; z: number; separator: number }
  id: number
  body: number
  piece: Released
  design: Partial<Design> & Pick<Design, 'paint'>
  revision: number
}

export interface DebrisDelta {
  put: Fragment[]
  remove: number[]
}

const budget = 16 * 1024
const envelope = JSON.stringify({ put: [], remove: [] }).length
const refreshTicks = 30 * 60
const maxWaitTicks = 2 * 60
const encoder = new TextEncoder()
const sizes = new WeakMap<Fragment, { tick: number; bytes: number }>()

// The room finishes a tick before publishing the same objects to every socket.
function wireCost(f: Fragment, tick: number) {
  const cached = sizes.get(f)
  if (cached?.tick === tick) return cached.bytes
  const bytes = encoder.encode(JSON.stringify(f)).length + 1
  sizes.set(f, { tick, bytes })
  return bytes
}

// Estimate closest approach over two seconds. This only orders sends.
// The server still sweeps actual trajectories on each physics step.
function priority(f: Fragment, viewer?: Flight) {
  if (!viewer || f.body !== viewer.b.id) return 4
  const p = f.piece
  const x = p.x - viewer.x,
    y = p.y - viewer.y,
    z = p.z - viewer.z
  const u = p.vx - viewer.vx,
    v = p.vy - viewer.vy,
    w = p.vz - viewer.vz
  const speed2 = u * u + v * v + w * w
  const t = speed2 ? Math.max(0, Math.min(2, -(x * u + y * v + z * w) / speed2)) : 0
  const d2 = (x + t * u) ** 2 + (y + t * v) ** 2 + (z + t * w) ** 2
  return d2 < 100 ** 2 ? 1 : d2 < 2000 ** 2 ? 2 : 3
}

// One feed per ordered WebSocket. Only take a delta when the socket can send.
// A blocked recipient retains IDs, never stale copies of the room's poses.
export class DebrisFeed {
  private sent = new Map<number, { revision: number; tick: number }>()
  private waiting = new Map<number, number>()

  take(
    field: ReadonlyMap<number, Fragment>,
    viewer: Flight | undefined,
    tick: number,
  ): DebrisDelta | undefined {
    for (const f of field.values()) {
      const last = this.sent.get(f.id)
      if (last?.revision === f.revision && tick - last.tick < refreshTicks) continue
      if (!this.waiting.has(f.id)) this.waiting.set(f.id, tick)
    }

    const queues: Fragment[][] = [[], [], [], [], []]
    let oldest: Fragment | undefined
    for (const [id, since] of this.waiting) {
      const f = field.get(id)
      if (!f) {
        this.waiting.delete(id)
        continue
      }
      // Guarantee progress even under continuous arrivals near the viewer.
      if (!oldest && tick - since >= maxWaitTicks) {
        oldest = f
        continue
      }
      const last = this.sent.get(id)
      const changed = last && last.revision !== f.revision
      queues[changed || f.piece.hit != null ? 0 : priority(f, viewer)].push(f)
    }
    if (oldest) queues[0].unshift(oldest)
    // Reserve space for the oldest overdue item before paging removals.
    // Otherwise even one disappearing ID per packet can hold it indefinitely.
    const remove: number[] = []
    const reserve = oldest ? wireCost(oldest, tick) : 0
    const floor = Math.max(budget * 0.75, reserve)
    let left = budget - envelope
    for (const id of this.sent.keys()) {
      if (field.has(id)) continue
      const cost = String(id).length + 1
      if (left - cost < floor) break
      this.sent.delete(id)
      remove.push(id)
      left -= cost
    }
    const put: Fragment[] = []
    // A single large design can exceed the allowance. Send it alone rather
    // than permanently blocking that fragment and everything behind it.
    fill: for (const queue of queues) {
      for (const f of queue) {
        const cost = wireCost(f, tick)
        if ((put.length || remove.length) && cost > left) break fill
        left -= cost
        put.push(f)
        this.waiting.delete(f.id)
        this.sent.set(f.id, { revision: f.revision, tick })
      }
    }
    if (put.length || remove.length) return { put, remove }
  }
}
