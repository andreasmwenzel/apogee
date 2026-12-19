import { credit, beginTest, type Laboratory } from '../progress/career.ts'
import { EntryForecasts } from '../flight/entry-forecast.ts'
import { validImpactSettings, type ImpactSettings } from '../flight/impact-settings.ts'
import { resolveContacts, freeFlight, type Sweep } from '../flight/contact.ts'
import { railTarget } from '../flight/debris-rails.ts'
import { RoomDebris } from './debris.ts'
import { pads } from './pads.ts'
import type { Design } from '../vehicle/parts.ts'
import { roomSession } from './session.ts'
import type { Session, FlightEvent } from '../flight/session.ts'
import { rotateLanded } from '../flight/rotation.ts'
import { terrainAt } from '../world/surface.ts'
import { measure, type FlightExperiment } from '../flight/sim.ts'
import { blocker, dt, type Pilot } from './model.ts'
import { allowed, rates, type ScenarioAction } from './protocol.ts'
import { integer, record } from '../validation.ts'
import { required } from '../required.ts'
export type Member = {
  vessel: number
  pauseAt?: number
  id: number
  session: Session
  ack: number
  ready?: Design
  stop: boolean
}
export class FlightRoom {
  private forecasts = new EntryForecasts()
  readonly debris = new RoomDebris()
  scenario?: ScenarioAction
  experiment?: FlightExperiment
  tick = 0
  rate = 1
  reason = ''
  revision = 0
  onEvent?: (id: number, event: Pick<FlightEvent, 'type' | 'message'>) => void
  onContact?: (a: number, b: number, first: boolean) => void

  members = new Map<number, Member>()
  get host() {
    return this.members.keys().next().value
  }
  join() {
    const id = required(pads.find((p) => !this.members.has(p.id))).id
    const member: Member = {
      id,
      vessel: 0,
      session: roomSession(),
      ack: 0,
      stop: false,
    }
    this.members.set(id, member)
    this.refresh()
    return member
  }
  private refresh() {
    this.revision++
  }
  leave(id: number) {
    const member = this.members.get(id)
    if (member) this.debris.retain(member.session.state.f, member.vessel)
    this.members.delete(id)
    if (this.rate !== 1) {
      this.rate = 1
      this.reason = 'Pilot left'
    }
    this.refresh()
  }
  impacts?: ImpactSettings
  tune(value: ImpactSettings) {
    this.impacts = { ...value }
    for (const { f } of this.debris.detached) f.impacts = this.impacts
    for (const pilot of this.members.values())
      pilot.session.dispatch({ type: 'impacts', value: this.impacts })
    this.refresh()
  }
  input(m: Member, data: unknown) {
    if (this.members.get(m.id) !== m || !record(data) || !integer(data.seq) || data.seq !== m.ack + 1) return
    m.ack = data.seq
    this.apply(m, data.command)
  }

  // Server-authored actions share command validation without consuming a client sequence number.
  apply(m: Member, c: unknown) {
    if (this.members.get(m.id) !== m || !record(c)) return

    if (c.type === 'triggerScenario') {
      if (m.id === this.host && this.scenario?.armed) this.scenario.armed = false
      return
    }
    if (c.type === 'impacts') {
      if (this.impacts && this.host === m.id && validImpactSettings(c.value)) this.tune(c.value)
      return
    }
    if (c.type === 'rate') {
      if (this.host === m.id && integer(c.value) && rates.includes(c.value)) {
        this.rate = c.value
        this.reason = ''
      }
      return
    }
    if (c.type === 'stop') {
      m.stop = !!m.session.state.f?.node && !m.stop
      return
    }
    if (c.type === 'retire') {
      this.debris.retain(m.session.state.f, m.vessel)
      m.session = roomSession()
      delete m.pauseAt
      delete m.ready
      m.vessel = 0
      m.stop = false
      this.refresh()
      return
    }
    if (c.type === 'ready' && !m.session.state.f) {
      if (c.value === null) {
        if (!m.ready) return
        delete m.ready
      } else {
        // A pilot must withdraw before submitting a different draft.
        if (m.ready) return
        const check = roomSession()
        if (!check.dispatch({ type: 'launch', value: { site: 2, config: c.value } })) {
          this.onEvent?.(m.id, {
            type: 'notice',
            message: 'Check the vehicle and liftoff thrust before joining',
          })
          return
        }
        m.ready = required(check.state.f).config
      }
      this.refresh()
      return
    }
    if (c.type === 'launchTogether') {
      const ready = [...this.members.values()].filter((p) => p.ready)
      if (m.id === this.host && ready.length >= 2) for (const pilot of ready) this.launch(pilot, pilot.ready)
      return
    }
    if (!allowed(c)) return
    if (c.type === 'launch') {
      if (m.session.state.f || !record(c.value) || c.value.site !== 2) return
      this.launch(m, c.value.config)
      return
    }
    if (!m.session.dispatch(c)) return
    if (c.type === 'stage') this.refresh()
    if (!m.session.state.f?.node) m.stop = false
    if (
      this.rate > 4 &&
      ['trim', 'throttle', 'stage', 'surge', 'slide', 'heave', 'relaunch'].includes(c.type)
    ) {
      this.rate = 1
      this.reason = 'P' + m.id + ' · flight control'
    }
  }
  lab?: Laboratory
  watch(m: Member, session: Session) {
    session.subscribe((e) => {
      const f = session.state.f
      if (this.lab && f && e.type === 'staged') credit(this.lab, f, e)
      this.onEvent?.(m.id, e)
    })
  }
  nextVessel = 1
  private launch(m: Member, config: unknown) {
    const session = roomSession({ epoch: this.tick / 60, lab: this.lab })
    if (this.impacts) session.dispatch({ type: 'impacts', value: this.impacts })
    this.watch(m, session)
    if (!session.dispatch({ type: 'launch', value: { site: 2, config, tier: this.lab?.level } })) {
      this.onEvent?.(m.id, { type: 'notice', message: 'Launch rejected · Check the vehicle and thrust' })
      return
    }
    const f = required(session.state.f)
    if (this.lab) beginTest(this.lab, f)
    // Give each vehicle a separate launch site in the rotating Terra frame.
    rotateLanded(f, pads[m.id - 1].metres / (f.b.R * f.b.spin))
    const h = terrainAt(f.b, measure(f), 0) + 1
    f.x *= 1 + h / f.b.R
    f.y *= 1 + h / f.b.R
    rotateLanded(f, 0)
    delete m.ready
    m.session = session
    for (const key of this.lastTouch.keys())
      if (key.split('-').includes(String(m.id))) this.lastTouch.delete(key)
    m.vessel = this.nextVessel++
    this.rate = 1
    this.reason = ''
    this.refresh()
  }
  private moving: Sweep[] = []
  readonly lastTouch = new Map<string, number>()
  private resolveContacts = (pilots: Pilot[]) => {
    resolveContacts(
      this.moving,
      dt,
      (a, b, speed, release, piece) => {
        if (piece) this.debris.changed(piece)
        this.rate = 1
        // A sustained push still resolves every tick. Only the first touch
        // interrupts the normal publication cadence and announces speed.
        const pair = a + '-' + b + (release ? '-stage' : '')
        const last = this.lastTouch.get(pair)
        this.lastTouch.set(pair, this.tick)
        const first = release === 'hit' || last === undefined || this.tick - last >= 30
        this.onContact?.(a, b, first)
        if (!first) return
        this.reason =
          (a < 0 ? 'Debris and P' : 'P' + a + (release ? ' debris and P' : ' and P')) +
          b +
          ' · contact at ' +
          speed.toFixed(1) +
          ' m/s'
      },
      {
        owners: this.debris.contactOwners(pilots),
        refresh: (id, f) => {
          this.onEvent?.(id, { type: f.end ? 'ended' : 'notice', message: f.event })
          this.refresh()
        },
      },
    )
    this.moving.length = 0
  }
  private advance = (p: Pilot, experiment?: FlightExperiment) => {
    const m = required(this.members.get(p.id)),
      f = p.f
    const body = f.b,
      before = f.stages.length,
      hull = f.hull,
      wreck = f.wreck,
      released = f.released,
      end = f.end
    const start =
      (this.members.size > 1 || this.debris.detached.length) && freeFlight(f)
        ? { x: f.x, y: f.y, z: f.z }
        : undefined
    m.session.tick(Infinity, experiment)
    if (this.lab && f.testFlight) {
      const sample = measure(f)
      credit(this.lab, f, { altitude: sample.alt, spread: sample.ap - sample.pe })
    }
    if (body !== f.b) this.debris.retain(f, m.vessel, body, released)
    if (start && body === f.b && freeFlight(f)) this.moving.push({ id: p.id, f, start })
    if (m.stop && (!f.node || (p.pauseAt !== undefined && (this.tick + 1) / 60 + 1e-8 >= p.pauseAt)))
      m.stop = false
    if (wreck !== f.wreck || body !== f.b || before !== f.stages.length || hull !== f.hull || end !== f.end)
      this.refresh()
  }

  // Derive live poses from the sessions. A member never owns a second flight.
  active() {
    const pilots: Pilot[] = []
    for (const m of this.members.values()) {
      const { f, epoch } = m.session.state
      if (f)
        pilots.push({
          id: m.id,
          vessel: m.vessel,
          f,
          pauseAt: m.stop && f.node ? epoch + f.node.at : m.pauseAt,
        })
    }
    return pilots
  }
  step(afterTick?: () => void) {
    const pilots = this.active()
    let blocked = false
    for (let i = 0; i < this.rate; i++) {
      if (this.rate > 4) {
        this.reason = blocker(pilots, this.tick, this.debris, this.rate)
        blocked = !!this.reason
        if (this.reason) {
          this.rate = 1
          if (i) return
        }
      }
      this.forecasts.begin()
      const experiment =
        this.debris.detached.length || pilots.some((p) => p.f.released)
          ? { forecasts: this.forecasts, ...this.experiment, observers: pilots.map((p) => railTarget(p.f)) }
          : this.experiment
      this.debris.advance(experiment)
      for (const p of pilots) {
        this.advance(p, experiment)
        if (p.pauseAt !== undefined && (this.tick + 1) * dt + 1e-8 >= p.pauseAt) {
          this.rate = 1
          delete required(this.members.get(p.id)).pauseAt
          if (!blocked) this.reason = 'P' + p.id + ' · maneuver'
        }
      }
      this.tick++
      this.resolveContacts(pilots)
      afterTick?.()
    }
  }
}
