import { leaveBlocker, parseSave, type Save, type World } from '../fleet/snapshot.ts'
import { isArchived, vesselMode, type Vessel } from '../fleet/registry.ts'
import { createSession } from '../flight/session.ts'
import { model } from '../flight/history.ts'
import { required } from '../required.ts'
import type { Frame, HostSave } from './host.ts'

// Align room ticks to the system calendar. Preserve the fractional tick in epoch.
// Keep parked ships, flight logs and progress outside the transient pilot seats.
export function beginVisit(
  system: string,
  owner: string,
  name: string,
  personal: { json: string; targets: string[] },
  developerMode = false,
): HostSave {
  const save = parseSave(personal.json, system, undefined, developerMode)
  function enter(world: World): Frame {
    const { fleet, progress } = world
    const active = fleet.entries.find((e) => e.id === fleet.active)
    const checkpoint = structuredClone(active?.checkpoint ?? createSession().snapshot())
    if (!active) checkpoint.epoch = fleet.clock
    checkpoint.warp = 1
    const visitors: Frame['seats'] = []
    for (const entry of fleet.entries) {
      if (entry === active || isArchived(entry.mode) || !entry.unattended) continue
      const pilot = entry.visitor?.pilot ?? 'unattended-' + entry.id
      if (pilot === owner || visitors.some((v) => v.pilot === pilot)) throw Error('Duplicate pilot')
      visitors.push({
        pilot,
        name: entry.visitor?.name ?? 'Autopilot',
        ship: entry.name,
        vessel: entry.number,
        stop: false,
        checkpoint: structuredClone(entry.checkpoint),
      })
    }
    return {
      background: world,
      lab: save.mode === 'career' ? progress.lab : undefined,
      tick: Math.floor(fleet.clock * 60),
      rate: 1,
      next: fleet.serial + 1,
      contacts: [],
      controlled: 1,
      impacts: world.impacts,
      debris: [],
      seats: [
        {
          pilot: owner,
          name,
          ship: active?.name ?? '',
          vessel: active?.number ?? 0,
          stop: false,
          checkpoint,
        },
        ...visitors,
      ],
    }
  }
  const { launchSnapshot, segmentSnapshot } = save.world
  return {
    format: 1,
    model,
    system,
    workshop: save.workshop,
    epoch: save.world.fleet.clock - Math.floor(save.world.fleet.clock * 60) / 60,
    current: enter(save.world),
    launchSnapshot,
    segmentSnapshot,
    history: [],
    targets: personal.targets.map((json) => {
      const target = parseSave(json, system, save.mode, developerMode)
      return { id: target.operation, frame: enter(target.world) }
    }),
  }
}

export function endVisit(room: HostSave): Save[] {
  const saves: Save[] = []
  const ids = new Map<number, string>()
  const launchSnapshot = room.launchSnapshot && crypto.randomUUID()
  const segmentSnapshot = room.segmentSnapshot && crypto.randomUUID()
  function convert(frame: Frame, operation: string, launch?: string, segment?: string) {
    const world = structuredClone(required(frame.background))
    world.impacts = frame.impacts
    const { fleet } = world
    const now = (fleet.clock += (frame.tick - Math.floor(fleet.clock * 60)) / 60)
    if (frame.lab) world.progress.lab = frame.lab
    fleet.serial = Math.max(fleet.serial, frame.next - 1)
    const prior = fleet.active
    delete fleet.active
    for (const [i, seat] of frame.seats.entries()) {
      const checkpoint = structuredClone(seat.checkpoint)
      const flight = checkpoint.flight
      if (!flight) continue
      checkpoint.epoch = now - flight.t
      const f = required(createSession({ checkpoint }).state.f)
      const existing = fleet.entries.find((e) => e.number === seat.vessel)
      const entry: Vessel = {
        id: existing?.id ?? ids.get(seat.vessel) ?? crypto.randomUUID(),
        name: existing?.name ?? seat.ship,
        history: existing?.history ?? [],
        number: seat.vessel,
        mode: vesselMode(f),
        unattended: i + 1 !== frame.controlled && !!leaveBlocker(f),
        savedAt: now,
        updated: Date.now(),
        checkpoint: { ...checkpoint, flight },
      }
      if (i > 0 && frame.controlled !== i + 1) entry.visitor = { pilot: seat.pilot, name: seat.name }
      if (existing) {
        delete existing.visitor
        Object.assign(existing, entry)
      } else fleet.entries.push(entry)
      ids.set(entry.number, entry.id)
      if (i + 1 === frame.controlled) fleet.active = entry.id
      world.progress.best = Math.max(world.progress.best, f.peak)
    }
    for (const entry of fleet.entries) {
      if (
        entry.visitor &&
        frame.seats.some((s) => s.pilot === entry.visitor?.pilot) &&
        !frame.seats.some((s) => s.vessel === entry.number)
      ) {
        entry.mode = 'retired'
        delete entry.unattended
        delete entry.visitor
      }
    }
    if (prior && fleet.active !== prior) {
      const old = fleet.entries.find((e) => e.id === prior)
      if (old && !frame.seats.some((s) => s.vessel === old.number)) old.mode = 'retired'
    }
    for (const group of frame.debris) {
      const source = fleet.entries.find((e) => e.number === -group.id)
      if (!source) continue
      const debris = source.debris ?? (source.debris = { next: 1, groups: [] })
      for (const { piece, design } of group.pieces) {
        debris.groups.push({
          body: group.body,
          t: now,
          design: { ...source.checkpoint.flight.config, ...design },
          debug: !!frame.impacts,
          impacts: group.impacts,
          released: [{ ...piece, serial: debris.next++ }],
        })
      }
    }
    world.launchSnapshot = launch
    world.segmentSnapshot = segment
    const save: Save = {
      format: 1,
      model,
      system: room.system,
      operation,
      world,
      workshop: required(room.workshop),
      mode: frame.lab ? 'career' : 'sandbox',
    }
    saves.push(parseSave(JSON.stringify(save), room.system, save.mode, !!frame.impacts))
  }
  const target = (key?: string) => required(room.targets.find((t) => t.id === key)).frame
  if (launchSnapshot) convert(target(room.launchSnapshot), launchSnapshot)
  if (segmentSnapshot) convert(target(room.segmentSnapshot), segmentSnapshot, launchSnapshot, segmentSnapshot)
  convert(room.current, crypto.randomUUID(), launchSnapshot, segmentSnapshot)
  return saves
}
