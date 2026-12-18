import assert from 'node:assert/strict'
import { createSession } from '../../src/flight/session.ts'
import { required } from '../../src/required.ts'
import { parts } from '../../src/vehicle/parts.ts'
import { fit, testCore } from '../assembly-helpers.ts'

export function deployChute(payload: 'pod' | 'stack', speed: number) {
  const stack = fit(testCore(), parts.chute[0])
  const config = payload === 'pod' ? fit(stack, parts.separator[0]) : stack
  const s = createSession()
  assert.ok(s.dispatch({ type: 'launch', value: { site: 2, config } }))
  const f = required(s.state.f)
  Object.assign(f, { throttle: 0, y: f.b.R + 1200, vy: -speed })
  if (payload === 'pod') assert.ok(s.dispatch({ type: 'stage' }))
  else f.stages[0].fuel = 0
  assert.ok(s.dispatch({ type: 'stage' }))
  return s
}
