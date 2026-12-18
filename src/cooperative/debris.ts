import { advanceGroup, type Released, type ReleasedGroup } from '../flight/separation.ts'
import type { Flight, FlightExperiment } from '../flight/sim.ts'
import type { Fragment } from './debris-feed.ts'
import { dt, type Pilot } from './model.ts'

type Detached = { id: number; f: ReleasedGroup }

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
    this.detached = this.detached.filter(({ f }) => {
      advanceGroup(f, dt, f.t, experiment)
      f.t += dt
      return !!f.released
    })
  }

  private register(f: Flight, body: number, pieces: Released[]) {
    for (const piece of pieces) {
      if (this.records.has(piece)) continue
      const design = piece.nodes ? { nodes: [], paint: f.config.paint } : (f.hull ?? f.config)
      const fragment = { id: this.next++, body, piece, design, revision: 0 }
      this.records.set(piece, { fragment, hit: piece.hit, force: piece.force })
    }
  }

  changed(piece: Released) {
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
