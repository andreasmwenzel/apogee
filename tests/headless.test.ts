import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Keep the imports inside the test so Node checks the entire runtime dependency tree.
await test('flight and rehearsal run without the browser or Svelte', async () => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context)
      assert.doesNotMatch(result.url, /\/node_modules\/svelte\/|\.svelte\b|\/src\/(ui|render)\//)
      return result
    },
  })
  try {
    const { createSession } = await import('../src/flight/session.ts')
    const { rehearse } = await import('../src/vehicle/rehearsal.ts')
    const { design } = await import('../src/vehicle/parts.ts')
    const session = createSession()
    const config = design()
    const events: string[] = []
    session.subscribe((event) => events.push(event.type))
    assert.ok(session.dispatch({ type: 'launch', value: { site: 2, config, auto: true } }))
    assert.deepEqual(events, ['launch'])
    const flight = session.state.f
    assert.ok(flight)
    assert.equal(flight.t, 0)
    const fuel = flight.stages[0].fuel
    session.tick()
    assert.ok(flight.stages[0].fuel < fuel)
    events.length = 0
    const before = session.snapshot()
    assert.ok(rehearse(session.state.bodies, 2, config).orbit)
    assert.deepEqual(session.snapshot(), before)
    assert.deepEqual(events, [])
  } finally {
    hooks.deregister()
  }
})
