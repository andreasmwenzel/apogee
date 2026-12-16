import { expect, test, vi } from 'vitest'
import { loadProfile } from '../src/app/profile.ts'
import { draftPerformance } from '../src/flight/propulsion.ts'
import { createTraffic } from '../src/map/sandbox.ts'
import { design, emptyDesign } from '../src/vehicle/parts.ts'
import { system } from '../src/world/system.ts'
import { displayState, surface } from '../src/ui/surface.svelte.ts'
import Assembly from '../src/ui/assembly/Assembly.svelte'
import Chart from '../src/ui/map/Chart.svelte'

vi.mock('../src/flight/propulsion.ts', { spy: true })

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

test('the inspector samples only the selection and replaces it at the same preview time', () => {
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
    s.bodies = system(1.25)
    s.traffic = createTraffic(s.bodies)
    s.traffic[0].name = 'Replacement'
    const sample = vi.spyOn(s.traffic[0], 'at')
    paint()
    expect(document.querySelector('.craftInfo h1')?.textContent).toBe('Replacement')
    expect(sample).toHaveBeenCalledExactlyOnceWith(0)
    view.clear()
    s.previewTime = 42
    paint()
    expect(sample).toHaveBeenLastCalledWith(42)
    expect(calls[0]).toHaveBeenCalledTimes(1)
  } finally {
    view.clear()
  }
})
