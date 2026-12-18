import { heldControls } from '../src/app/held-controls.ts'
import { expect, test, vi } from 'vitest'
import { measure, start } from '../src/flight/sim.ts'
import { loadProfile } from '../src/app/profile.ts'
import { draftPerformance } from '../src/flight/propulsion.ts'
import { createTraffic } from '../src/map/sandbox.ts'
import { design, emptyDesign } from '../src/vehicle/parts.ts'
import { system } from '../src/world/system.ts'
import { displayState, surface } from '../src/ui/surface.svelte.ts'
import Assembly from '../src/ui/assembly/Assembly.svelte'
import Chart from '../src/ui/map/Chart.svelte'
import Conditions from '../src/ui/light/Conditions.svelte'
import { createSession } from '../src/flight/session.ts'
import { epochs, spinPeriod, launchSite, sunlight, dot } from '../src/world/ephemeris.ts'

vi.mock('../src/flight/propulsion.ts', { spy: true })

test('the Sun marker follows the rotating launch horizon through a full day', () => {
  const { state: s } = loadProfile(undefined)
  s.site = 2
  s.conditions = true
  const view = surface(Conditions)
  const period = spinPeriod(system()[2])
  try {
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      s.bodies = createSession({ epoch: fraction * period, offset: epochs.noon }).state.bodies
      const b = s.bodies[2]
      const pad = launchSite(b, 0)
      const light = sunlight(s.bodies, b, 0, pad)
      const up = dot(light, pad) / b.R
      view.paint(document.body, { s: displayState(s) })
      const position = document.querySelector('.sunPath g')?.getAttribute('transform') ?? ''
      const [x, y] = position.slice(10, -1).split(' ').map(Number)
      expect(y < 72).toBe(up > 0)
      expect(y).toBeLessThan(96)
      if (fraction === 0.25) expect(x).toBeGreaterThan(180)
      if (fraction === 0.75) expect(x).toBeLessThan(56)
    }
  } finally {
    view.clear()
  }
})

test('the workshop computes performance once per design and launch body', () => {
  const { state: s } = loadProfile(undefined, new URLSearchParams('mode=sandbox'))
  const view = surface(Assembly)
  s.bodies = system()
  s.config = design()
  const paint = () => view.paint(document.body, { s: displayState(s), moveStage: vi.fn() })
  try {
    paint()
    const ratio = () => document.querySelector('.buildBottom span b')?.textContent
    const terra = ratio()
    expect(terra).toBeTruthy()
    s.category = 'tank'
    paint()
    expect(draftPerformance).toHaveBeenCalledTimes(1)
    s.site = 3
    paint()
    expect(ratio()).not.toEqual(terra)
    s.config = emptyDesign()
    paint()
    expect(ratio()).toBeUndefined()
    expect(draftPerformance).toHaveBeenCalledTimes(3)
  } finally {
    view.clear()
  }
})

test('the inspector samples only the selection and replaces it at the same system time', () => {
  const { state: s } = loadProfile(undefined)
  const view = surface(Chart)
  s.bodies = system()
  s.traffic = createTraffic(s.bodies)
  const calls = s.traffic.map((track) => vi.spyOn(track, 'at'))
  const paint = () => view.paint(document.body, { s: displayState(s), editNode: vi.fn() })
  try {
    paint()
    expect(calls.every((call) => call.mock.calls.length === 0)).toBe(true)
    s.objectId = 'meridian'
    paint()
    expect(calls[0]).toHaveBeenCalledExactlyOnceWith(0)
    expect(calls.slice(1).every((call) => call.mock.calls.length === 0)).toBe(true)
    s.bodies = system()
    s.traffic = createTraffic(s.bodies)
    s.traffic[0].name = 'Replacement'
    const sample = vi.spyOn(s.traffic[0], 'at')
    paint()
    expect(document.querySelector('.craftInfo h1')?.textContent).toBe('Replacement')
    expect(sample).toHaveBeenCalledExactlyOnceWith(0)
    view.clear()
    s.groundTime = 42
    paint()
    expect(sample).toHaveBeenLastCalledWith(42)
    expect(calls[0]).toHaveBeenCalledTimes(1)
  } finally {
    view.clear()
  }
})

test('before launch the map shows the system clock and the current warp mode', () => {
  const { state: s } = loadProfile(undefined)
  const view = surface(Chart)
  s.bodies = system()
  s.traffic = createTraffic(s.bodies)
  const paint = () => view.paint(document.body, { s: displayState(s), editNode: vi.fn() })
  const warp = () => document.querySelector('[data-do=warp]')
  try {
    s.clock = 86_400 + 3661
    paint()
    expect(document.querySelector('#systemClock')?.textContent).toBe('Day 2 · 01:01:01')
    expect(document.querySelector('#clock')).toBeNull()
    expect(warp()?.textContent).toBe('1×')
    expect(document.querySelector('[data-do=warpDown]')?.hasAttribute('disabled')).toBe(true)
    s.warp = 10_000
    paint()
    expect(warp()?.textContent).toBe('10k×Warp')
    expect(warp()?.getAttribute('aria-label')).toBe('Time warp 10k× Warp · T cycles')
    expect(document.querySelector('.warp')?.getAttribute('data-mode')).toBe('warp')
    expect(document.querySelector('[data-do=warpDown]')?.hasAttribute('disabled')).toBe(false)
    s.warp = 3
    paint()
    expect(warp()?.textContent).toBe('3×Physics')
  } finally {
    view.clear()
  }
})

test('manual flight stays available when the final research tier adds auto-execute', () => {
  const { state: s } = loadProfile(undefined)
  s.bodies = system()
  s.traffic = createTraffic(s.bodies)
  const f = (s.f = start(s.bodies, 2, design(), false))
  f.y += 120000
  f.vx = measure(f).circular
  f.throttle = 0
  f.orbit = true
  f.node = { at: 60, normal: 10, prograde: 20, radial: 0, armed: false }
  s.editingNode = true
  const view = surface(Chart)
  const paint = () => view.paint(document.body, { s: displayState(s), editNode: vi.fn() })
  try {
    for (const level of [1, 4, 6, 7]) {
      s.lab.level = level
      paint()
      expect(document.querySelector('[data-do="flyNode"]')).toBeTruthy()
      expect(!!document.querySelector('[data-do="execute"]')).toBe(level === 7)
      expect(f.node.armed).toBe(false)
    }
    s.career = false
    s.lab.level = 1
    paint()
    expect(document.querySelector('[data-do="execute"]')).toBeTruthy()
    for (const host of [false, true]) {
      s.shared = { ...shared, host }
      paint()
      expect(document.querySelector('[data-do="flyNode"]')).toBeTruthy()
      expect(document.querySelector('[data-do="execute"]')).toBeNull()
    }
  } finally {
    view.clear()
  }
})

const shared = {
  host: false,
  connected: true,
  ready: false,
  readyCount: 0,
  name: 'P2',
  vessel: 1,
  rate: 1,
  reason: '',
  stop: false,
  pilots: [],
  pad: 2,
}
test('a held throttle follows a checkpoint but never a replacement ship', () => {
  vi.useFakeTimers()
  try {
    const { state: s } = loadProfile(undefined)
    s.shared = { ...shared }
    s.view = 'pad'
    s.f = start(system(), 2, design())
    const send = vi.fn(() => true)
    const controls = heldControls({ s, send })
    const shift = new KeyboardEvent('keydown', { code: 'ShiftLeft' })
    controls.flightThrottle(shift)
    s.f = { ...s.f }
    vi.advanceTimersByTime(100)
    expect(send).toHaveBeenCalledWith('trim', 1)
    controls.release('ShiftLeft')
    send.mockClear()
    controls.flightThrottle(shift)
    s.shared.vessel = 2
    vi.advanceTimersByTime(100)
    expect(send).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})
