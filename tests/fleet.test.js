import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { on, once } from 'node:events'
import WebSocket from 'ws'
import { serveFleet } from '../server/fleet.js'
import { system } from '../src/sim.js'

const terra = system()[2]
const orbit = [2, 0, 690000, 0, Math.sqrt(terra.mu / 690000), 0, 0, 25]

async function relay(t) {
  const server = createServer()
  serveFleet(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const host = '127.0.0.1:' + server.address().port
  t.after(() => server.close())
  return (room = 'public', scale = 1) => {
    const ws = new WebSocket('ws://' + host + '/fleet?room=' + room + '&scale=' + scale, {
      origin: 'http://' + host,
    })
    t.after(() => ws.terminate())
    const inbox = on(ws, 'message')
    const read = async () => JSON.parse((await inbox.next()).value[0])
    return { ws, read }
  }
}

test(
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
    assert.equal(pilot.name, hello.callsign)
    assert.deepEqual(pilot.orbit, orbit)
    a.ws.send('null')
    assert.equal((await b.read()).pilot.orbit, null)
    a.ws.send(JSON.stringify(orbit))
    assert.equal((await b.read()).pilot.id, pilot.id)
    a.ws.close()
    const departure = await b.read()
    assert.equal(departure.count, 1)
    assert.equal(departure.pilot.orbit, null)
  },
)

test('invalid packets and trajectories never reach the map', { timeout: 3000 }, async (t) => {
  const join = await relay(t)
  const viewer = join()
  await viewer.read()
  for (const data of ['{', '{}', '[2,0,1000,0,0,0,0,1]', JSON.stringify([99, ...orbit.slice(1)])]) {
    const a = join()
    await a.read()
    assert.equal((await viewer.read()).count, 2)
    a.ws.send(data)
    const [code] = await once(a.ws, 'close')
    assert.ok([1007, 1008].includes(code))
    const departure = await viewer.read()
    assert.equal(departure.pilot.orbit, null)
    assert.equal(departure.count, 1)
  }
})
