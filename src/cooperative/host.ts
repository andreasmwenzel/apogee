import { laboratory, unlock } from '../progress/career.ts'
import { FlightRoom, type Member } from './room.ts'
import { roomSession } from './session.ts'
import { Replication } from './replication.ts'
import { required } from '../required.ts'
import { integer, record, list } from '../validation.ts'
import { vesselSnapshot, isArchived } from '../fleet/registry.ts'
import { impactDefaults, validImpactSettings } from '../flight/impact-settings.ts'
import { leaveBlocker, tuned, tunedWorld, type World } from '../fleet/snapshot.ts'
import { isCheckpoint } from '../flight/checkpoint.ts'
import { model } from '../flight/history.ts'
import type { HostStatus, Update } from './protocol.ts'

type Seat = { pilot: string; name: string; ship: string }
type Peer = {
  developer?: boolean
  initialized?: boolean
  leave: () => void
  seat: number
  seq: number
  send: (msg: Update) => void
}
function frame(room: FlightRoom, seats: Seat[], controlled: number, background?: World) {
  return {
    lab: room.lab && structuredClone(room.lab),
    background,
    tick: room.tick,
    rate: room.rate,
    next: room.nextVessel,
    contacts: [...room.lastTouch],
    controlled,
    impacts: room.impacts,
    debris: room.debris.snapshot(),
    seats: seats.map((seat, index) => {
      const member = required(room.members.get(index + 1))
      return { ...seat, vessel: member.vessel, stop: member.stop, checkpoint: member.session.snapshot() }
    }),
  }
}
export type Frame = ReturnType<typeof frame>
export interface HostSave {
  workshop?: string
  format: 1
  model: typeof model
  system: string
  epoch: number
  current: Frame
  launchSnapshot?: string
  segmentSnapshot?: string
  targets: { id: string; frame: Frame }[]
  history: string[]
}
export function validFrame(frame: unknown): frame is Frame {
  return (
    record(frame) &&
    (frame.impacts === undefined || validImpactSettings(frame.impacts)) &&
    integer(frame.tick) &&
    integer(frame.next) &&
    integer(frame.controlled) &&
    list(frame.contacts) &&
    list(frame.debris) &&
    list(frame.seats) &&
    frame.seats.every(
      (s) =>
        record(s) &&
        typeof s.pilot === 'string' &&
        typeof s.name === 'string' &&
        typeof s.ship === 'string' &&
        integer(s.vessel) &&
        isCheckpoint(s.checkpoint),
    )
  )
}
export function restore(snapshot: Frame) {
  const room = new FlightRoom()
  if (
    !Number.isSafeInteger(snapshot.tick) ||
    snapshot.tick < 0 ||
    !snapshot.seats.length ||
    snapshot.seats.length > 8 ||
    new Set(snapshot.seats.map((s) => s.pilot)).size !== snapshot.seats.length
  )
    throw Error('Invalid crew')
  if (!Number.isSafeInteger(snapshot.controlled) || !snapshot.seats[snapshot.controlled - 1])
    throw Error('Missing controlled seat')
  room.lab = snapshot.lab && structuredClone(snapshot.lab)
  room.tick = snapshot.tick
  room.rate = snapshot.rate
  for (const [key, tick] of snapshot.contacts) room.lastTouch.set(key, tick)
  room.nextVessel = snapshot.next
  room.impacts = snapshot.impacts
  for (const seat of snapshot.seats) {
    const m = room.join()
    if (!isCheckpoint(seat.checkpoint)) throw Error('Invalid crew checkpoint')
    m.session = roomSession({ checkpoint: seat.checkpoint, lab: room.lab })
    room.watch(m, m.session)
    m.session.state.pause = false
    m.stop = seat.stop
    m.vessel = seat.vessel
  }
  room.debris.restore(snapshot.debris)
  if (snapshot.impacts) room.tune(snapshot.impacts)
  return room
}

// The first seat permanently belongs to the system owner. Sockets can disappear
// without changing seat IDs, vessel identities or the order of contact resolution.
export class HostFlight {
  system: string
  epoch: number
  room = new FlightRoom()
  private replication = new Replication(this.room)
  private seats: Seat[] = []
  private peers = new Map<number, Peer>()
  private launchSnapshot?: string
  private segmentSnapshot?: string
  private targets = new Map<string, Frame>()
  private history = new Set<string>()
  private controlled = 1
  private generation = 0
  private warning?: { token: string; message: string; target: Frame }
  private frozen = false
  private disconnectPending = false
  private revision = 0
  private persist: (save: HostSave, rewind: boolean) => Promise<void>
  private writing?: Promise<void>
  private dirty = false
  private rewindPending = false
  private background?: World
  private workshop?: string
  readonly shared: boolean
  readonly developerMode: boolean
  private holder?: number
  returning = false
  get ownerSequence() {
    return this.peers.get(1)?.seq ?? 0
  }
  get canReturn() {
    return (
      !!this.background &&
      !this.shared &&
      this.peers.size === 1 &&
      this.peers.has(1) &&
      !this.paused &&
      !this.writing &&
      !this.dirty &&
      this.room.rate === 1
    )
  }
  constructor(
    system: string,
    epoch: number,
    persist: HostFlight['persist'],
    saved?: HostSave,
    career = false,
    shared = false,
    developerMode = false,
  ) {
    this.developerMode = developerMode && !career
    if (this.developerMode) this.room.tune(impactDefaults)
    this.shared = shared
    this.system = system
    this.epoch = epoch
    this.persist = persist
    if (career) this.room.lab = laboratory()
    if (saved) {
      if (
        saved.format !== 1 ||
        saved.model.format !== model.format ||
        !!saved.current.lab !== career ||
        saved.model.engine !== model.engine ||
        saved.model.catalogue !== model.catalogue ||
        saved.system !== system
      )
        throw Error('Unsupported room')
      for (const frame of [saved.current, ...saved.targets.map((t) => t.frame)]) {
        if (
          this.developerMode
            ? !validImpactSettings(frame.impacts)
            : frame.impacts ||
              frame.seats.some((s) => tuned(s.checkpoint)) ||
              frame.debris.some((d) => d.impacts) ||
              (frame.background && tunedWorld(frame.background))
        )
          throw Error('Unexpected developer settings')
      }
      this.epoch = saved.epoch
      this.background = saved.current.background
      this.workshop = saved.workshop
      this.room = restore(saved.current)
      this.replication = new Replication(this.room)
      this.seats = saved.current.seats.map(({ pilot, name, ship }) => ({ pilot, name, ship }))
      this.controlled = saved.current.controlled
      this.history = new Set(saved.history)
      this.launchSnapshot = saved.launchSnapshot
      this.segmentSnapshot = saved.segmentSnapshot
      for (const { id, frame } of saved.targets) this.targets.set(id, frame)
      for (const id of [this.launchSnapshot, this.segmentSnapshot])
        if (id && !this.targets.has(id)) throw Error('Missing target')
    }
  }
  reserveOwner(pilot: string, name: string) {
    if (!this.shared || this.seats.length) return
    this.room.join()
    this.seats.push({ pilot, name, ship: '' })
  }
  get paused() {
    return (
      this.returning ||
      (this.shared ? !this.peers.size : !this.peers.has(1)) ||
      !!this.warning ||
      this.frozen ||
      this.disconnectPending
    )
  }
  get size() {
    return this.peers.size
  }
  get saved() {
    return !this.writing && !this.dirty
  }
  snapshot(): HostSave {
    return {
      format: 1,
      workshop: this.workshop,
      model,
      system: this.system,
      epoch: this.epoch,
      current: frame(this.room, this.seats, this.controlled, this.background),
      launchSnapshot: this.launchSnapshot,
      segmentSnapshot: this.segmentSnapshot,
      targets: Array.from(this.targets, ([id, frame]) => ({ id, frame })),
      history: [...this.history],
    }
  }
  private board(before?: Frame) {
    this.history.clear()
    for (const seat of this.seats) if (seat.ship) this.history.add(seat.name + ' — ' + seat.ship)
    this.targets.clear()
    this.launchSnapshot = before ? crypto.randomUUID() : undefined
    if (before && this.launchSnapshot) this.targets.set(this.launchSnapshot, before)
    this.segmentSnapshot = undefined
    if (this.room.members.get(this.controlled)?.session.state.f) {
      this.segmentSnapshot = crypto.randomUUID()
      this.targets.set(this.segmentSnapshot, frame(this.room, this.seats, this.controlled, this.background))
    }
  }
  save() {
    this.dirty = true
    if (!this.writing) {
      const write = async () => {
        while (this.dirty) {
          this.dirty = false
          const rewind = this.rewindPending
          const disconnect = this.disconnectPending
          await this.persist(this.snapshot(), rewind)
          if (disconnect && !this.dirty) {
            this.disconnectPending = false
            this.reset()
          }
          if (rewind) {
            this.rewindPending = false
            this.frozen = false
            this.reset()
          }
        }
      }
      this.writing = write()
        .catch(() => {
          this.dirty = true
          this.room.reason = 'Save pending · Retrying'
        })
        .finally(() => {
          this.writing = undefined
        })
    }
    return this.writing
  }
  private reset() {
    this.generation++
    this.replication = new Replication(this.room)
    for (const peer of this.peers.values()) peer.seq = 0
    for (const member of this.room.members.values()) {
      member.ack = 0
      member.session.state.pause = false
    }
  }
  private emptySeat() {
    return (
      this.seats.findIndex(
        (s, i) =>
          i > 0 &&
          !this.peers.has(i + 1) &&
          !s.ship &&
          !this.room.members.get(i + 1)?.session.state.f &&
          ![...this.targets.values()].some((t) => t.seats[i]?.ship),
      ) + 1
    )
  }
  canSeat(pilot: string) {
    const seat = this.seats.findIndex((s) => s.pilot === pilot) + 1
    if (seat) return seat !== 1 && !this.peers.has(seat)
    return !this.warning && !this.frozen && (this.seats.length < 8 || !!this.emptySeat())
  }
  connect(
    pilot: string,
    name: string,
    owner: boolean,
    send: Peer['send'],
    leave: () => void = () => {},
    developer = false,
  ) {
    let seat = this.seats.findIndex((p) => p.pilot === pilot) + 1
    if (!seat) {
      if (owner !== !this.seats.length || !this.canSeat(pilot)) throw Error('Seat unavailable')
      seat = this.seats.length < 8 ? this.room.join().id : this.emptySeat()
      const member = required(this.room.members.get(seat))
      const parked = this.background?.fleet.entries.find(
        (e) => e.visitor?.pilot === pilot && !isArchived(e.mode) && !e.unattended,
      )
      this.seats[seat - 1] = { pilot, name, ship: parked?.name ?? '' }
      if (parked) {
        member.session = roomSession({
          checkpoint: vesselSnapshot(parked, this.epoch + this.room.tick / 60),
          lab: this.room.lab,
        })
        this.room.watch(member, member.session)
        member.vessel = parked.number
      }
    }
    if (owner !== (seat === 1) || this.peers.has(seat)) throw Error('Pilot already connected')
    if (this.room.impacts)
      this.room.members.get(seat)?.session.dispatch({ type: 'impacts', value: this.room.impacts })
    const peer = { seat, send, leave, seq: 0, developer: this.developerMode && owner && developer }
    this.peers.set(seat, peer)
    if (this.shared) this.holder ??= seat
    this.seats[seat - 1].name = name
    this.warning = undefined
    this.reset()
    return {
      input: (data: unknown) => this.input(peer, data),
      disconnect: () => {
        if (this.peers.get(seat) !== peer) return
        this.peers.delete(seat)
        this.warning = undefined
        this.reset()
        if (this.shared && seat === this.holder) {
          this.holder = this.peers.keys().next().value
          this.room.rate = 1
        }
        if (!this.shared && seat === 1) {
          this.room.rate = 1
          this.disconnectPending = true
        }
        if (!this.returning) return this.save()
      },
    }
  }
  private input(peer: Peer, data: unknown) {
    if (
      this.peers.get(peer.seat) !== peer ||
      !record(data) ||
      data.generation !== this.generation ||
      data.seq !== peer.seq + 1 ||
      !record(data.command) ||
      (!this.shared && !this.peers.has(1)) ||
      this.returning ||
      this.frozen ||
      this.disconnectPending
    )
      return
    const c = data.command
    const host = !this.shared && peer.seat === 1
    peer.seq++
    const member = required(this.room.members.get(host ? this.controlled : peer.seat))
    if (this.warning) {
      if (!host || c.value !== this.warning.token) return
      if (c.type === 'cancelRestore') {
        this.warning = undefined
        this.reset()
      } else if (c.type === 'confirmRestore') void this.revert(this.warning.target)
      return
    }
    if (c.type === 'leave') {
      const reason = leaveBlocker(member.session.state.f)
      if (reason) this.room.onEvent?.(member.id, { type: 'notice', message: reason })
      else peer.leave()
      return
    }
    if (host && c.type === 'workshop' && typeof c.value === 'string') {
      try {
        const draft: unknown = JSON.parse(c.value)
        if (record(draft) && record(draft.workshops) && list(draft.blueprints)) this.workshop = c.value
      } catch {
        // A malformed draft must not invalidate the next fleet checkpoint.
      }
      return
    }
    if (c.type === 'unlock') {
      if ((host || this.shared) && this.room.lab && unlock(this.room.lab)) void this.save()
      return
    }
    if (host && c.type === 'revert') {
      const ref =
        c.value === 'launch' ? this.launchSnapshot : c.value === 'segment' ? this.segmentSnapshot : undefined
      const target = ref && this.targets.get(ref)
      if (!target) return
      const affected = new Set(this.history)
      for (const seat of [...target.seats, ...this.seats])
        if (seat.ship) affected.add(seat.name + ' — ' + seat.ship)
      this.warning = {
        target,
        token: crypto.randomUUID(),
        message: 'Rewind the clock and every ship? ' + [...affected].join(' · '),
      }
      this.reset()
      return
    }
    if (host && c.type === 'control' && integer(c.value) && this.room.members.has(c.value)) {
      if (c.value !== 1 && !this.room.members.get(c.value)?.session.state.f) return
      if (c.value === this.controlled) return
      this.controlled = c.value
      this.board()
      this.reset()
      void this.save()
      return
    }
    if (
      this.shared &&
      c.type === 'cede' &&
      peer.seat === this.holder &&
      integer(c.value) &&
      this.peers.has(c.value)
    ) {
      this.holder = c.value
      this.room.rate = 1
      this.reset()
      return
    }
    if (!this.shared && !host && peer.seat === this.controlled) return
    if (c.type === 'rate') {
      if (host || (this.shared && (peer.seat === this.holder || c.value === 1)))
        this.room.apply(required(this.room.members.get(1)), c)
      return
    }
    if (c.type === 'retire') {
      if ((host && this.controlled !== 1) || leaveBlocker(member.session.state.f)) return
      this.room.apply(member, c)
      this.seats[member.id - 1].ship = ''
      if (host) this.board()
      this.reset()
      void this.save()
      return
    }
    if (c.type === 'impacts') {
      if (peer.developer && validImpactSettings(c.value)) {
        this.room.tune(c.value)
        void this.save()
      }
      return
    }
    if (c.type === 'triggerScenario' || c.type === 'launchTogether' || c.type === 'ready') return
    if (c.type === 'launch' && (!host || this.controlled === 1) && !member.session.state.f) {
      const before = frame(this.room, this.seats, this.controlled, this.background)
      this.room.apply(member, c)
      if (member.vessel) {
        const seat = this.seats[member.id - 1]
        seat.ship =
          (typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 32) : 'Ship') +
          ' ' +
          member.vessel
        this.history.add(seat.name + ' — ' + seat.ship)
        if (host) this.board(before)
        void this.save()
      }
    } else if (c.type !== 'launch') this.room.apply(member, c)
    member.ack = peer.seq
  }
  private async revert(target: Frame) {
    this.frozen = true
    await this.save()
    if (!this.saved || this.warning?.target !== target || !this.peers.has(1)) {
      this.frozen = false
      return
    }
    const next = restore(target)
    while (next.members.size < this.seats.length) next.join()
    this.background = target.background
    if (this.background)
      this.epoch = this.background.fleet.clock - Math.floor(this.background.fleet.clock * 60) / 60
    this.room = next
    for (const [i, seat] of this.seats.entries()) seat.ship = target.seats[i]?.ship ?? ''
    this.controlled = target.controlled
    if (this.launchSnapshot && this.targets.get(this.launchSnapshot) === target) this.board()
    this.warning = undefined
    this.rewindPending = true
    this.reset()
    await this.save()
  }
  step() {
    if (this.returning) return
    if (!this.paused) this.room.step()
    const online = [...this.peers.keys()]
    this.replication.publish(
      () => true,
      (m: Member, msg) => {
        for (const peer of this.peers.values()) {
          const host = !this.shared && peer.seat === 1
          if ((host ? this.controlled : peer.seat) !== m.id) continue
          const authority: HostStatus = {
            workshop: host && !peer.initialized ? this.workshop : undefined,
            lab: this.room.lab,
            own: peer.seat,
            controlled: this.shared ? 0 : this.controlled,
            holder: this.holder,
            online,
            generation: this.generation,
            frozen: this.paused,
            ships: this.seats.map((s, i) => ({ seat: i + 1, pilot: s.name, name: s.ship })),
            launch: !!this.launchSnapshot,
            segment: !!this.segmentSnapshot,
            saved: this.saved,

            warning:
              host && this.warning ? { token: this.warning.token, message: this.warning.message } : undefined,
          }
          peer.initialized = true
          peer.send({ ...msg, authority, ack: peer.seq, host: this.holder ?? (host ? m.id : 1) })
        }
      },
      10,
      false,
    )
    if (++this.revision % 600 === 0 && (!this.paused || this.dirty)) void this.save()
  }
}
