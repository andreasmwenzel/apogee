import { FlightRoom, type Member } from '../../../src/cooperative/room.ts'
import type { Flight } from '../../../src/flight/sim.ts'
import type { Design } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'
import { command } from '../launch/mission.ts'

export type Actor = { pilot: Member; flight: Flight }
export type Setup = (run: Scenario) => void
export type Placement = (flight: Flight) => void

// One instance per room. The browser and the Node runner use the same setup
// and the same after-tick hook, including every physics tick within warp.
export class Scenario {
  readonly room: FlightRoom
  readonly host: Member
  readonly actors = new Map<string, Actor>()
  #events = new Map<number, Array<() => void>>()
  #steps: Array<() => void> = []
  constructor(setup: Setup, room = new FlightRoom(), host = room.join()) {
    this.room = room
    this.host = host
    setup(this)
    if (!this.actors.size) throw Error('Scenario needs a pilot')
    host.ack = 0
  }
  spawn(name: string, design: Design, place: Placement, site = 2) {
    if (!name.trim() || this.actors.has(name)) throw Error('Expected a unique pilot name: ' + name)
    const pilot = this.actors.size ? this.room.join() : this.host
    command(this.room, pilot, 'launch', { site, config: design })
    const flight = required(pilot.session.state.f)
    place(flight)
    const actor = { pilot, flight }
    this.actors.set(name, actor)
    return actor
  }
  send(actor: Actor, type: string, value?: unknown) {
    command(this.room, actor.pilot, type, value)
  }
  at(tick: number, event: () => void) {
    if (!Number.isSafeInteger(tick) || tick <= this.room.tick) throw Error('Expected a future physics tick')
    const events = this.#events.get(tick) ?? []
    events.push(event)
    this.#events.set(tick, events)
  }
  eachTick(step: () => void) {
    this.#steps.push(step)
  }
  afterTick = () => {
    const tick = this.room.tick
    for (const event of this.#events.get(tick) ?? []) event()
    this.#events.delete(tick)
    for (const step of this.#steps) step()
  }
  step() {
    this.room.step(this.afterTick)
  }
  action(actor: Actor, label: string, apply: () => void) {
    if (this.room.scenario) throw Error('This scenario already has a host action')
    const state = {
      label,
      progress: label,
      complete: label + ' · Done',
      armed: true,
      remaining: 1,
      owner: actor.pilot.id,
    }
    this.room.scenario = state
    this.eachTick(() => {
      if (!state.armed && state.remaining) {
        state.remaining = 0
        apply()
      }
    })
  }
  trigger() {
    command(this.room, this.host, 'triggerScenario')
  }
}
