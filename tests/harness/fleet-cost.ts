// Compare the same 60 seconds of piloted flight with more saved coasts.
// No network, renderer, storage writes or contacts inside the timed region.
import assert from 'node:assert/strict'
import { registry } from '../../src/fleet/registry.ts'
import { createSession } from '../../src/flight/session.ts'
import { measure, start } from '../../src/flight/sim.ts'
import { design } from '../../src/vehicle/parts.ts'

for (const count of [0, 8, 128, 512]) {
  const data = new Map<string, string>()
  const fleet = registry({
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v)
    },
  })
  function craft(index: number) {
    const session = createSession({ traffic: fleet.traffic })
    const f = start(session.state.bodies, 2, design(), false)
    session.state.f = f
    f.throttle = 0
    f.y += 95000 + index * 250
    f.vx = measure(f).circular
    f.vy = 0
    fleet.begin('Vessel ' + index, session)
    return session
  }
  for (let i = 1; i <= count; i++) fleet.park(craft(i))
  assert.equal(fleet.fleet.filter((v) => v.mode === 'coast').length, count)
  const pilot = craft(0)
  const times: number[] = []
  for (let i = -600; i < 3600; i++) {
    const t = performance.now()
    pilot.tick()
    if (i >= 0) times.push(performance.now() - t)
  }
  times.sort((a, b) => a - b)
  const mean = times.reduce((a, b) => a + b) / times.length
  console.log({ count, meanMs: mean, p99Ms: times[Math.floor(times.length * 0.99)] })
}
