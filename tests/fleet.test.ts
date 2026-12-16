import type { TestContext } from 'node:test'
import { readMessage } from '../src/fleet/protocol.ts'
import { missions, fleetMilestone } from '../src/progress/program.ts'
import { period } from '../src/flight/maneuvers.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { on, once } from 'node:events'
import WebSocket from 'ws'
import { serveFleet } from '../server/fleet.ts'
import { system, start, defaults } from '../src/flight/sim.ts'

const terra = system()[2]
const orbit = [2, 0, 690000, 0, Math.sqrt(terra.mu / 690000), 0, 0, 25]

async function relay(t: TestContext) {
  const server = createServer()
  serveFleet(server, 'local')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const host = '127.0.0.1:' + address.port
  t.after(() => {
    server.close()
  })
  return (room = 'public', scale: number | 'full' = 1) => {
    const ws = new WebSocket('ws://' + host + '/fleet?room=' + room + '&scale=' + scale, {
      origin: 'http://' + host,
    })
    t.after(() => ws.terminate())
    const inbox = on(ws, 'message')
    const read = async () => {
      const packet = await inbox.next()
      assert.ok(!packet.done)
      const data: unknown = packet.value[0]
      assert.ok(Buffer.isBuffer(data))
      return readMessage(data.toString())
    }
    return { ws, read }
  }
}

await test(
  'an arriving pilot sees coasts in the same room and scale until thrust or disconnect',
  { timeout: 3000 },
  async (t) => {
    const join = await relay(t)
    const a = join()
    const hello = await a.read()
    assert.equal(hello.count, 1)
    a.ws.send(JSON.stringify(orbit))
    assert.equal((await join('group').read()).count, 1)
    assert.equal((await join('public', 'full').read()).count, 1)
    const b = join()
    assert.equal((await b.read()).count, 2)
    assert.equal((await a.read()).count, 2)
    const { pilot } = await b.read()
    assert.ok(pilot)
    assert.equal(pilot.name, hello.callsign)
    assert.deepEqual(pilot.orbit, orbit)
    a.ws.send('null')
    assert.equal((await b.read()).pilot?.orbit, null)
    a.ws.send(JSON.stringify(orbit))
    assert.equal((await b.read()).pilot?.id, pilot.id)
    a.ws.close()
    const departure = await b.read()
    assert.equal(departure.count, 1)
    assert.equal(departure.pilot?.orbit, null)
  },
)

await test('invalid packets and trajectories never reach the map', { timeout: 3000 }, async (t) => {
  const join = await relay(t)
  const viewer = join()
  await viewer.read()
  for (const data of ['{', '{}', '[2,0,1000,0,0,0,0,1]', JSON.stringify([99, ...orbit.slice(1)])]) {
    const a = join()
    await a.read()
    assert.equal((await viewer.read()).count, 2)
    const closed = new Promise<number>((resolve) => a.ws.once('close', resolve))
    a.ws.send(data)
    assert.ok([1007, 1008].includes(await closed))
    const departure = await viewer.read()
    assert.equal(departure.pilot?.orbit, null)
    assert.equal(departure.count, 1)
  }
})

await test('the client rejects malformed room, pilot and score updates', () => {
  const pilot = { id: 'pilot-1', name: 'Atlas', orbit, scores: [] }
  for (const packet of [
    {},
    { count: 'two' },
    { pilot: { ...pilot, orbit: [99, ...orbit.slice(1)] } },
    { pilot: { ...pilot, orbit: orbit.slice(1) } },
    { score: { name: 'Atlas', scores: [null] } },
  ]) {
    assert.throws(() => readMessage(JSON.stringify(packet)), /Invalid fleet message/)
  }
})

await test('In sync needs two coasts at the same world within one percent of the shorter period', () => {
  const f = { ...start(system(), 2, defaults), b: terra, y: orbit[2], vx: orbit[4] }
  const peer = { b: terra, duration: period(f) }
  const fleet = { sharing: true, peers: [peer] }
  const index = fleetMilestone(fleet, f)
  assert.ok(index !== undefined)
  assert.equal(missions[index][0], 'In sync')
  for (const factor of [0.989, 1.011]) {
    peer.duration = period(f) * factor
    assert.equal(fleetMilestone(fleet, f), undefined)
  }
  peer.duration = period(f)
  peer.b = system()[6]
  assert.equal(fleetMilestone(fleet, f), undefined)
  peer.b = terra
  fleet.sharing = false
  assert.equal(fleetMilestone(fleet, f), undefined)
})

await test('room pilots see completed scores and drop them on departure', { timeout: 3000 }, async (t) => {
  const join = await relay(t)
  const pilot = join()
  const hello = await pilot.read()
  const watcher = join()
  await watcher.read()
  await pilot.read()
  pilot.ws.send(JSON.stringify({ type: 'score', course: 2, points: 86 }))
  const { score } = await watcher.read()
  assert.ok(score)
  assert.equal(score.name, hello.callsign)
  assert.equal(score.scores[2], 86)
  const late = join()
  await late.read()
  assert.equal((await late.read()).pilot?.scores[2], 86)
  await watcher.read()
  pilot.ws.close()
  assert.deepEqual((await watcher.read()).pilot?.scores, [])
})
