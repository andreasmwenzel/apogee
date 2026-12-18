// Fly the same missions in any revision and print what happened as JSON. revisions.ts copies this
// file into older source trees, so import only modules that released revisions also have.
// A command an older revision does not know is recorded as rejected and the mission carries on.
import { registry } from '../../src/fleet/registry.ts'
import { loadProfile } from '../../src/app/profile.ts'
import { createSession, type Session } from '../../src/flight/session.ts'
import type { SessionOptions } from '../../src/flight/session-state.ts'
import { isCheckpoint } from '../../src/flight/checkpoint.ts'
import { measure, position, type Flight } from '../../src/flight/sim.ts'
import { stageSequence, sequenceKey } from '../../src/vehicle/staging.ts'
import { place } from '../../src/vehicle/assembly.ts'
import { design, install, parts, starter, type Design } from '../../src/vehicle/parts.ts'
import { epochs } from '../../src/world/ephemeris.ts'

export interface Entry {
  tick: number
  label: string
  data: unknown
}
export interface Recording {
  missions: { name: string; entries: Entry[]; error?: string }[]
  // Local storage as the game writes it, with every mission in the fleet.
  storage: Record<string, string>
}

function need<T>(value: T | null | undefined, what: string): T {
  if (value == null) throw Error(what)
  return value
}
const fit = (config: Design, ...hardware: Parameters<typeof install>[1][]) =>
  hardware.reduce((c, part) => need(install(c, part), 'Cannot fit ' + part.name), config)

const recovery = fit(design(), parts.chute[0], parts.separator[0])
// Puff thrusters and a reaction wheel on opposite sides of the core.
const thrusters = [
  { part: parts.utility[12], at: 0.2 },
  { part: parts.utility[14], at: 0.7 },
].reduce(
  (c, { part, at }) => need(place(c, part, { host: 1, angle: 0, at }, 2), 'Cannot mount ' + part.name),
  recovery,
)

function memory() {
  const data = new Map<string, string>()
  return {
    data,
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

function pilot(entries: Entry[], world: ReturnType<typeof registry>, options: SessionOptions) {
  let s: Session
  function log(label: string, data: unknown) {
    // Serialize now. Later ticks mutate the same objects.
    const saved: unknown = JSON.parse(JSON.stringify(data))
    entries.push({ tick: s.state.tick, label, data: saved })
  }
  const state = () => log('state', s.snapshot())
  function board(options: SessionOptions) {
    s = createSession(options)
    s.subscribe((event) => {
      log('event ' + event.type, event)
      world.record(event, s)
    })
    return s
  }
  s = board(options)
  const flight = () => need(s.state.f, 'No flight')
  return {
    flight,
    session: () => s,
    send(type: string, value?: unknown) {
      const accepted = s.dispatch({ type, value })
      log('command ' + type, { value, accepted })
      state()
      return accepted
    },
    run(ticks: number) {
      for (let i = 1; i <= ticks; i++) {
        s.tick()
        if (i % 60 === 0 || i === ticks) state()
      }
    },
    until(goal: string, done: (f: Flight) => unknown) {
      for (let i = 1; !s.state.f || !done(s.state.f); i++) {
        if (s.state.f?.end) throw Error(`${s.state.f.end} before: ${goal}`)
        if (i > 18000) throw Error(`Timed out before: ${goal}`)
        s.tick()
        if (i % 60 === 0) state()
      }
      state()
    },
    // Reload the way the browser does, through text.
    reload() {
      const saved: unknown = JSON.parse(JSON.stringify(s.snapshot()))
      if (!isCheckpoint(saved)) throw Error('The flight cannot be reloaded')
      board({ checkpoint: saved })
      state()
    },
  }
}
type Pilot = ReturnType<typeof pilot>

function parkingOrbit(p: Pilot, config = recovery) {
  p.send('launch', { site: 2, config, auto: false })
  const f = p.flight()
  Object.assign(f, { y: f.b.R + 67200, throttle: 0, pitch: Math.PI / 2 })
  f.vx = measure(f).circular
  p.until('orbit', (f) => f.orbit)
}
// Separate the pod and fly its parachute down with the pilot's own controls.
function comeHome(p: Pilot) {
  p.until('free descent', (f) => !f.node && measure(f).vr < 0 && measure(f).pe < f.b.H)
  for (let i = 0; i < 6 && !p.flight().capsule; i++) p.send('stage')
  p.send('warp', 1)
  p.send('warp', 'up')
  p.send('warp', 'up')
  p.until('parachute height', (f) => measure(f).alt < 2500)
  p.send('stage')
  p.reload()
  p.until('touchdown', (f) => f.landed)
}

const missions: { name: string; options?: SessionOptions; fly: (p: Pilot) => void }[] = [
  {
    name: 'Orbit, two planned burns and a manual return',
    fly(p) {
      parkingOrbit(p)
      p.send('node')
      p.send('node', { axis: 'normal', amount: 10 })
      p.send('appendNode')
      p.send('node', { axis: 'prograde', amount: 4 })
      p.send('execute')
      p.reload()
      p.until('both burns', (f) => !f.node)
      p.send('node', { axis: 'prograde', amount: -60 })
      p.send('execute')
      comeHome(p)
    },
  },
  {
    name: 'Manual ascent with edited staging',
    fly(p) {
      const edit = (from: string, to: string, join: boolean) => {
        const groups = stageSequence(p.flight())
        const at = (id: string) => groups.findIndex((row) => sequenceKey([row]).split('+').includes(id))
        p.send('staging', { sequence: sequenceKey(groups), from: at(from), id: from, to: at(to), join })
      }
      p.send('launch', { site: 2, config: recovery, auto: false })
      p.until('liftoff', Boolean)
      p.send('stageLock')
      p.send('stage')
      p.send('stageLock')
      p.send('steer', 0.4)
      p.run(90)
      p.send('steer', 0)
      p.send('hold', 'prograde')
      p.run(900)
      // Release the boosters, then split the core's separation from the next ignition.
      p.send('stage')
      edit('i1', 'd1', false)
      p.reload()
      p.run(600)
      p.send('stage')
      p.send('throttle', 0.5)
      p.run(120)
      p.send('stage')
      p.run(120)
      p.send('yaw', 0.3)
      p.send('bank', -0.3)
      p.run(60)
      p.send('throttle', 0)
      p.run(300)
    },
  },
  {
    name: 'Moon landing, surface walk and launch with a sample',
    fly(p) {
      p.send('launch', { site: 6, config: recovery, auto: false })
      const f = p.flight()
      Object.assign(f, { y: f.y + 0.1, vy: -0.5, throttle: 0 })
      p.send('gear')
      p.until('lunar touchdown', (f) => f.landed)
      p.send('eva')
      p.send('steer', 1)
      p.send('jump')
      p.run(40)
      p.reload()
      p.until('end of the jump', (f) => !f.walk?.jump)
      p.until('clear of the ladder', (f) => need(f.walk, 'No crew outside').x > 8)
      p.send('steer', 0)
      p.send('sample')
      p.send('steer', -1)
      p.until('the ladder', (f) => need(f.walk, 'No crew outside').x < 4)
      p.send('eva')
      p.send('relaunch', false)
      p.until('climb', (f) => measure(f).alt > 20)
    },
  },
  {
    name: 'Station docking and refuelling',
    fly(p) {
      parkingOrbit(p)
      p.send('dock')
      if (p.flight().node) p.send('execute')
      p.until('final approach', (f) => f.node && !f.node.next)
      p.reload()
      p.until('docking', (f) => f.docked)
      p.send('refuel')
      p.run(120)
      p.reload()
      p.send('undock')
      p.run(240)
    },
  },
  {
    name: 'Free encounter with Ares',
    fly(p) {
      parkingOrbit(p)
      const f = p.flight()
      const ares = f.bodies[3]
      const at = position(ares, f.t)
      Object.assign(f, {
        b: f.bodies[0],
        x: at.x + ares.soi + 100,
        y: at.y,
        vx: at.vx - 300,
        vy: at.vy,
        orbit: false,
      })
      p.reload()
      p.until('Ares encounter', (f) => f.b.id === 3)
    },
  },
  {
    name: 'Thruster translation and attitude holds',
    fly(p) {
      parkingOrbit(p, thrusters)
      p.send('warp', 1)
      p.send('rcs')
      for (const axis of ['slide', 'heave', 'surge']) {
        p.send(axis, 1)
        p.run(60)
        p.send(axis, 0)
      }
      p.reload()
      for (const hold of ['retrograde', 'prograde', 'free']) {
        p.send('hold', hold)
        p.run(240)
      }
    },
  },
  {
    name: 'Field trip around the launchpad',
    fly(p) {
      p.send('fieldTrip', { config: recovery })
      const home = need(p.flight().walk, 'No crew outside').x
      p.send('jump')
      p.run(12)
      p.send('pause')
      p.reload()
      p.send('pause')
      p.send('steer', 1)
      p.run(60)
      p.send('rcs')
      p.send('jump')
      p.send('lift', 1)
      p.run(30)
      p.send('lift', 0)
      p.until('the first survey site', (f) => {
        const walk = need(f.walk, 'No crew outside')
        return !walk.jump && walk.x > 19
      })
      p.send('sample')
      p.send('steer', -1)
      p.until('the pad', (f) => need(f.walk, 'No crew outside').x <= home)
      p.send('refillPack')
    },
  },
  {
    name: 'Crash after cutting the engines',
    fly(p) {
      p.send('launch', { site: 2, config: design(starter), auto: false })
      p.until('liftoff', Boolean)
      p.run(240)
      p.send('throttle', 0)
      // Reach the end state itself. until() treats a lost ship as a failure.
      for (let i = 0; i < 60 && !p.flight().end; i++) p.run(60)
      if (!p.flight().end) throw Error('The ship survived')
    },
  },
]

export function fly(): Recording {
  const storage = memory()
  const world = registry(storage)
  const recorded = missions.map(({ name, options, fly }) => {
    const entries: Entry[] = []
    world.begin(name)
    const p = pilot(entries, world, { epoch: 50, offset: epochs.dawn, ...options })
    let error: string | undefined
    try {
      fly(p)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    world.park(p.session())
    return { name, entries, error }
  })
  for (const [mode, name, config] of [
    ['sandbox', 'Lander', thrusters],
    ['career', 'First light', design(starter)],
  ] as const) {
    const { state, save } = loadProfile(storage, new URLSearchParams({ mode }))
    state.blueprints.push({ name: name + ' blueprint', config })
    Object.assign(state, {
      name,
      config,
      site: 3,
      workshopView: 'build',
      bayFrame: { height: 12, top: 4, x: 2.5, z: -1.3 },
      best: 63000,
      science: 27,
      medals: [1, 2],
      orbits: [2, 6],
    })
    state.loose.push({ x: 0.3, y: 0.4, node: { slot: 'tank', index: 8, sides: [] } })
    Object.assign(state.lab, { level: 3, balance: 17, earned: ['climb', 'space'], launches: 7, best: 63000 })
    save()
  }
  return { missions: recorded, storage: Object.fromEntries(storage.data) }
}

if (import.meta.main) process.stdout.write(JSON.stringify(fly()))
