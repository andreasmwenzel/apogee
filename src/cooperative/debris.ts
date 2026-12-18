import { advanceDetached, obstacles, type Detached } from '../flight/debris-field.ts'
import { type Released } from '../flight/separation.ts'
import type { Flight, FlightExperiment } from '../flight/sim.ts'
import { system, type Body } from '../world/system.ts'
import type { Fragment } from './debris-feed.ts'
import { dt, type Pilot } from './model.ts'

// A flight advances its own pieces until it leaves their frame. Hand off
// only the physical group, never the pilot's slot, controls or session.
export class RoomDebris {
  detached: Detached[] = []
  private mounted = new Map<Released, Fragment>()
  attach(f: Flight, piece: Released, separator: number) {
    this.register(f, f.b.id, [piece])
    const fragment = this.records.get(piece)?.fragment
    if (!fragment) throw Error('Missing station module')
    fragment.mount = { x: piece.x - f.x, y: piece.y - f.y, z: piece.z - f.z, separator }
    this.mounted.set(piece, fragment)
  }
  // A mounted module follows the host until the contact solver transfers an
  // impulse. The scenario must detach struck modules before the next tick.
  collider?: { id: number; core: Flight; touched: Set<Released> };
  // Read the last completed poses without advancing mount ages a second time.
  *obstacles() {
    if (this.collider && this.mounted.size)
      yield { id: this.collider.id, body: this.collider.core.b, pieces: this.mounted.keys(), station: true }
    yield* obstacles(this.detached)
  }
  contactOwners(pilots: Pilot[]) {
    if (!this.collider || !this.mounted.size)
      return this.detached.length ? [...pilots, ...this.detached] : pilots
    const { id, core } = this.collider
    const released: Released[] = []
    for (const [p, fragment] of this.mounted) {
      const offset = fragment.mount
      if (!offset) continue
      p.x = core.x + offset.x
      p.y = core.y + offset.y
      p.z = core.z + offset.z
      p.vx = core.vx
      p.vy = core.vy
      p.vz = core.vz
      p.age += dt
      released.push(p)
    }
    return [...pilots, ...this.detached, { id, f: { b: core.b, t: core.t, released } }]
  }

  private next = 1
  private records = new WeakMap<Released, { fragment: Fragment; hit?: number; force: number }>()

  retain(f: Flight | null | undefined, vessel: number, b = f?.b, released = f?.released) {
    if (!f || !b || !released?.length) return
    if (this.mounted.size)
      for (const piece of released) {
        const fragment = this.mounted.get(piece)
        if (!fragment) continue
        this.mounted.delete(piece)
        delete fragment.mount
        fragment.revision++
      }
    this.detached.push({ id: -vessel, f: { b, released, t: f.t, impacts: f.impacts } })
    this.register(f, b.id, released)
  }

  advance(experiment?: FlightExperiment) {
    if (!this.detached.length) return
    this.detached = this.detached.filter((group) => advanceDetached(group, dt, experiment))
  }

  private register(f: Flight, body: number, pieces: Released[]) {
    for (const piece of pieces) {
      if (this.records.has(piece)) continue
      const design = piece.nodes ? { nodes: [], paint: f.config.paint } : (f.hull ?? f.config)
      const fragment = { id: this.next++, body, piece, design, revision: 0 }
      this.records.set(piece, { fragment, hit: piece.hit, force: piece.force })
    }
  }

  snapshot() {
    return structuredClone(
      this.detached.map(({ id, f }) => ({
        id,
        body: f.b.id,
        t: f.t,
        impacts: f.impacts,
        pieces: (f.released ?? []).map((piece) => {
          const fragment = this.records.get(piece)?.fragment
          if (!fragment) throw Error('Missing detached hardware')
          return fragment
        }),
      })),
    )
  }
  restore(groups: ReturnType<RoomDebris['snapshot']>, bodies: Body[] = system()) {
    for (const group of structuredClone(groups)) {
      const released = group.pieces.map((fragment) => {
        const { piece } = fragment
        this.next = Math.max(this.next, fragment.id + 1)
        this.records.set(piece, { fragment, hit: piece.hit, force: piece.force })
        return piece
      })
      this.detached.push({
        id: group.id,
        f: { b: bodies[group.body], t: group.t, impacts: group.impacts, released },
      })
    }
  }
  changed(piece: Released) {
    if (this.mounted.has(piece)) this.collider?.touched.add(piece)
    const record = this.records.get(piece)
    if (record) record.fragment.revision++
  }

  // Build once at publication time. All recipients see the same completed tick.
  field(pilots: Pilot[]) {
    const field = new Map<number, Fragment>()
    for (const fragment of this.mounted.values()) field.set(fragment.id, fragment)
    for (const { f } of pilots) if (f.released) this.register(f, f.b.id, f.released)
    for (const { f } of [...pilots, ...this.detached])
      for (const piece of f.released ?? []) {
        const record = this.records.get(piece)
        if (!record) continue
        const { fragment } = record
        if (record.hit !== piece.hit || record.force !== piece.force) {
          fragment.revision++
          record.hit = piece.hit
          record.force = piece.force
        }
        field.set(fragment.id, fragment)
      }
    return field
  }
}
