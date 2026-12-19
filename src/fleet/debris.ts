import { sources, views } from '../flight/debris-view.ts'
import { advanceDetached, obstacles, type Detached } from '../flight/debris-field.ts'
import { approach, pieceReach } from '../flight/encounter.ts'
import { onRail, railTarget, reachOf } from '../flight/debris-rails.ts'
import type { DebrisSave } from '../flight/checkpoint.ts'
import type { Flight } from '../flight/sim.ts'
import type { Released } from '../flight/separation.ts'
import { system } from '../world/system.ts'
import type { Vessel } from './registry.ts'

type Group = DebrisSave['groups'][number]
type Source = Pick<Vessel, 'id' | 'number' | 'debris'>
type RecordGroup = Detached & { source: Source; save: Group }
// Each vessel and its detached groups live in one storage record. The
// clock, contact solver and renderer see one field across all records.
export class FleetDebris {
  readonly groups: RecordGroup[] = []
  private bodies = system()
  private dirty = new Set<Source>()
  private attach(source: Source, save: Group) {
    for (const piece of save.released) {
      sources.set(piece, { id: source.number + '-' + piece.serial, design: save.design })
    }
    this.groups.push({
      id: -source.number,
      source,
      save,
      f: { b: this.bodies[save.body], t: save.t, impacts: save.impacts, released: save.released },
    })
  }
  retain(
    source: Source,
    f: Pick<Flight, 'config' | 'hull' | 'impacts'>,
    body: number,
    now: number,
    pieces: Released[],
    debug: boolean,
  ) {
    if (!pieces.length) return
    const data = (source.debris ??= { next: 1, groups: [] })
    const save: Group = {
      body,
      t: now,
      design: f.hull ?? f.config,
      impacts: f.impacts,
      debug,
      released: pieces.map((p) => ({ ...p, serial: data.next++ })),
    }
    data.groups.push(save)
    this.attach(source, save)
    this.dirty.add(source)
  }
  clear() {
    this.groups.length = 0
    this.dirty.clear()
  }
  restore(entry: Vessel, active = false) {
    for (const group of entry.debris?.groups ?? []) this.attach(entry, group)
    if (!active) this.park(entry)
  }
  park(entry: Vessel) {
    const f = entry.checkpoint.flight
    if (!f.released) return
    this.retain(entry, f, f.body, entry.savedAt, f.released, entry.checkpoint.mode === 'debug')
    delete f.released
  }
  hasLocal(body: number) {
    return this.groups.some(
      (g) => g.save.body === body && g.save.released.some((p) => p.hit == null && !onRail(p)),
    )
  }
  debug(piece: Released) {
    return !!piece.debug || this.groups.some((g) => g.save.debug && g.save.released.includes(piece))
  }
  // Return a physical-warp ceiling only when the proposed coast is unsafe.
  // Use deterministic counts so replay never depends on the host's CPU.
  physicalLimit(f: Flight, seconds: number) {
    if (!this.groups.length) return
    let candidates = 0
    const reach = reachOf(f)
    for (const group of this.groups) {
      if (group.save.body !== f.b.id) continue
      for (const p of group.save.released) {
        if (p.hit != null) continue
        const margin = seconds ** 2 * f.b.gravity
        if (approach(f, p, reach + pieceReach(p, seconds) + margin + 1, seconds)) {
          if (++candidates > 128) return 10
        }
      }
    }
    return candidates ? 50 : undefined
  }
  obstacles() {
    return obstacles(this.groups)
  }
  advance(now: number, pilot?: Flight) {
    if (!this.groups.length) return
    const experiment = pilot ? { observers: [railTarget(pilot)] } : undefined
    let count = 0
    for (const group of this.groups) {
      const { save, f, source } = group
      const elapsed = now - f.t
      if (elapsed > 1e-10) {
        // Keep ordinary ticks on the same Verlet path as the server.
        const seconds = Math.abs(elapsed - 1 / 60) < 1e-9 ? 1 / 60 : elapsed
        const live = advanceDetached(group, seconds, experiment)
        this.dirty.add(source)
        save.t = f.t = now
        if (!live) {
          const data = source.debris
          if (data) data.groups = data.groups.filter((g) => g !== save)
          continue
        }
        // advanceGroup only filters the original pieces, retaining IDs.
        save.released = f.released ?? []
      }
      this.groups[count++] = group
    }
    this.groups.length = count
  }
  flush(write: (entry: Source) => void) {
    for (const source of this.dirty) write(source)
    this.dirty.clear()
  }
}

export function soloDebris(field: FleetDebris, f: Flight, map: boolean) {
  if (!field.groups.length) {
    views.delete(f)
    return
  }
  const visible = f.released?.slice() ?? []
  const mapped = map ? visible.slice() : undefined
  for (const { save } of field.groups) {
    if (save.body !== f.b.id) continue
    for (const p of save.released) {
      if (p.hit == null) mapped?.push(p)
      if ((p.x - f.x) ** 2 + (p.y - f.y) ** 2 + (p.z - f.z) ** 2 <= 2000 ** 2) visible.push(p)
    }
  }
  views.set(f, visible)
  return mapped
}
