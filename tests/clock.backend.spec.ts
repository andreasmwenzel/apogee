import { expect, test, vi } from 'vitest'
import { systemClock, startPlay } from '../server/clock.ts'
import type { SolarSystem } from '../src/hosted/api.ts'

const system: SolarSystem = {
  id: 'test',
  name: 'Terra',
  mode: 'career',
  pilot: 'Nova',
  theme: 'cobalt',
  primaryColor: 'red',
  systemTime: 100,
}

function sample(sequence: number, ground: boolean, progress = 0) {
  return new URLSearchParams({
    sequence: String(sequence),
    ground: String(ground),
    progress: String(progress),
  })
}

test('the server clock excludes absence, counts warp once, and rejects stale samples', () => {
  const clock = systemClock(system, 0)
  const time = (seq: number, ms: number, ground: boolean, progress = 0) =>
    clock(sample(seq, ground, progress), ms)?.systemTime
  expect(time(1, 0, true)).toBe(100)
  expect(time(2, 5000, true)).toBe(105)
  expect(time(2, 5300, true)).toBeUndefined()
  expect(time(3, 6000, false, 125)).toBe(225)
  expect(time(4, 7000, false, 125)).toBe(225)
  expect(time(5, 86400000, true, 125)).toBe(225)
  expect(time(6, 86401000, true, 125)).toBe(226)
  expect(time(7, 86402000, false, NaN)).toBeUndefined()
  expect(time(7, 86402000, false, -1)).toBeUndefined()
  expect(time(7, 86402000, false, 1e15)).toBeUndefined()
  expect(time(7, 90000000, true, 125)).toBe(236)
  const leave = sample(8, true, 136)
  leave.set('away', 'true')
  expect(clock(leave, 90000500)?.systemTime).toBe(236.5)
  expect(time(9, 180000000, true, 136.5)).toBe(236.5)
})

test('opening and checkpointing a system use the current login and fail closed on handoff', async () => {
  const token = {
    subject: 'owner',
    sessionId: 'session',
    token: 'token',
    refreshToken: 'refresh',
    expires: 1e12,
  }
  const url = 'https://example.convex.cloud'
  const replies = [null, system, true, false]
  const requests: Request[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    requests.push(new Request(input, init))
    return Response.json({ status: 'success', value: replies.shift() })
  })
  expect(await startPlay(url, token, system.id)).toBeNull()
  const play = await startPlay(url, token, system.id)
  if (play && 'transfer' in play) throw Error('Unexpected transfer')
  expect(await play?.save({ ...token, token: 'new' }, sample(1, false, 34))).toBe(134)
  expect(requests[2].headers.get('authorization')).toBe('Bearer new')
  expect(await play?.save(token, sample(2, false, 45))).toBeNull()
  for (const fields of ['theme=red', 'displayName=+', 'theme=mint&displayName=Jo', 'role=admin']) {
    expect(await play?.updatePilot(token, new URLSearchParams(fields))).toBe(false)
  }
  expect(requests).toHaveLength(4)
})
