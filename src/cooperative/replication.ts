import { DebrisFeed } from './debris-feed.ts'
import { pilotSnapshot } from './session.ts'
import { Feed } from './wire.ts'
import { track } from './model.ts'
import type { Update } from './protocol.ts'
import type { FlightRoom, Member } from './room.ts'
import { required } from '../required.ts'

class Recipient {
  ack = -1
  revision = -1
  feed = new Feed()
  debris = new DebrisFeed()
  contacts = new Set<number>()
  cues?: string[]
  notice?: string
}

// Retain one-shot events until this recipient can accept its next packet.
export class Replication {
  private frame = 0
  private rate = 1
  private impact = false
  private recipients = new WeakMap<Member, Recipient>()
  private room: FlightRoom
  private recipient(m: Member) {
    let r = this.recipients.get(m)
    if (!r) {
      r = new Recipient()
      this.recipients.set(m, r)
    }
    return r
  }
  constructor(room: FlightRoom) {
    this.room = room
    room.onEvent = (id, e) => {
      const member = room.members.get(id)
      if (!member) return
      const r = this.recipient(member)
      if (e.message) r.notice = e.message
      if (['launch', 'liftoff', 'staged', 'orbit', 'landed', 'ended'].includes(e.type)) {
        r.cues ??= []
        if (r.cues.length < 8) r.cues.push(e.type === 'ended' ? 'impact' : e.type)
      }
    }
    room.onContact = (a, b, first) => {
      this.impact ||= first
      for (const m of room.members.values()) {
        const r = this.recipient(m)
        if (a > 0) r.contacts.add(a)
        r.contacts.add(b)
      }
    }
  }
  // Call once after every room step. A blocked recipient keeps pending events.
  publish(accept: (m: Member) => boolean, send: (m: Member, msg: Update) => void, hz = 10, adaptive = true) {
    const clock = this.room
    const change = this.rate !== clock.rate
    this.rate = clock.rate
    this.frame++
    if (!this.impact && !change && this.frame % (clock.rate > 4 ? 2 : 60 / hz)) return
    this.impact = false
    const pilots = clock.active()
    const field = clock.debris.field(pilots)
    const tracks = pilots.map((p) => {
      const t = track(p)
      t.t += required(clock.members.get(p.id)).session.state.epoch
      return t
    })
    const ready = [...clock.members.values()].filter((p) => p.ready).map((p) => p.id)
    for (const m of clock.members.values()) {
      const r = this.recipient(m)
      if (!accept(m)) {
        r.ack = -1
        continue
      }
      const geometry = r.revision !== clock.revision
      const full = r.contacts.size > 0 || change || geometry || r.ack !== m.ack || this.frame % 60 === 0
      const msg: Update = {
        id: m.id,
        host: required(clock.host),
        scenario: clock.scenario && { ...clock.scenario },
        impacts: geometry ? clock.impacts : undefined,
        roster: [...clock.members.keys()],
        ready: ready.length ? ready : undefined,
        tick: clock.tick,
        contacts: r.contacts.size ? [...r.contacts] : undefined,
        rate: clock.rate,
        reason: clock.reason,
        ack: m.ack,
        message: r.notice,
        cues: r.cues,
        stop: m.stop,
        tracks,
        coastWreck: full && m.session.state.f?.end && m.session.state.f.released?.length ? true : undefined,
        state: full ? pilotSnapshot(m.session.state) : undefined,
        debris: r.debris.take(field, m.session.state.f ?? undefined, clock.tick),
      }
      if (adaptive) r.feed.thin(msg)
      if (geometry) {
        msg.shapes = []
        for (const pilot of clock.members.values())
          if (pilot.ready && pilot !== m)
            msg.shapes.push({ id: pilot.id, design: pilot.ready, capsule: false })
        for (const { id, f } of pilots)
          if (id !== m.id)
            msg.shapes.push({
              id,
              design: f.hull ?? f.config,
              capsule: !!f.capsule,
              wreck: f.wreck && {
                ...f.wreck,
                time: f.wreck.time + required(clock.members.get(id)).session.state.epoch,
              },
            })
        r.revision = clock.revision
      }
      send(m, msg)
      r.contacts.clear()
      r.ack = m.ack
      delete r.notice
      delete r.cues
    }
  }
}
