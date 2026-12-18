import { advanceGroup, type Released } from '../flight/separation.ts'
import type { Flight } from '../flight/sim.ts'
import type { Fragment } from './debris-feed.ts'
import type { Update } from './protocol.ts'

// A display layer, outside the predicted pilot checkpoint. One scene has
// one copy of the field even while its original pilot is between flights.
const views = new WeakMap<Flight, Released[]>()
const sources = new WeakMap<Released, Fragment>()
export const visibleDebris = (f: Flight) => views.get(f) ?? f.released
export const debrisSource = (piece: Released) => sources.get(piece)

export class DebrisView {
  private subject?: Flight
  private entries = new Map<number, { fragment: Fragment; tick: number }>()
  get size() {
    return this.entries.size
  }
  receive({ debris, tick }: Pick<Update, 'debris' | 'tick'>) {
    if (!debris) return
    for (const id of debris.remove) this.entries.delete(id)
    for (const fragment of debris.put) {
      this.entries.set(fragment.id, { fragment, tick })
      sources.set(fragment.piece, fragment)
    }
  }
  frame(f: Flight | null | undefined, tick: number, map = false, core?: Flight) {
    // A previous camera target can still render as a nearby ship. Never
    // let it draw an old copy of the room field alongside the new target.
    if (this.subject && this.subject !== f) views.delete(this.subject)
    this.subject = f ?? undefined
    if (!f) return
    const mapped: Released[] | undefined = map ? [] : undefined
    const visible: Released[] = []
    views.set(f, visible)
    for (const entry of this.entries.values()) {
      const { piece, body } = entry.fragment
      const b = f.bodies[body]
      if (!b || tick < entry.tick) continue
      const mount = entry.fragment.mount
      if (mount) {
        if (core && core.b === f.b) {
          piece.x = core.x + mount.x
          piece.y = core.y + mount.y
          piece.z = core.z + mount.z
          if (Math.hypot(piece.x - f.x, piece.y - f.y, piece.z - f.z) <= 2000) visible.push(piece)
        }
        continue
      }
      const elapsed = (tick - entry.tick) / 60
      // After a long absence wait for the next correction on expensive paths.
      if (elapsed > 30) continue
      if (elapsed) {
        const start = entry.tick / 60 - (b.epoch ?? 0)
        const group = { b, t: start, impacts: f.impacts, released: [piece] }
        advanceGroup(group, elapsed, start)
        entry.tick = tick
        if (!group.released) {
          this.entries.delete(entry.fragment.id)
          continue
        }
      }
      if (body !== f.b.id) continue
      if (piece.hit == null) mapped?.push(piece)
      const range2 = (piece.x - f.x) ** 2 + (piece.y - f.y) ** 2 + (piece.z - f.z) ** 2
      if (range2 <= 2000 ** 2) visible.push(piece)
    }
    return mapped
  }
}
