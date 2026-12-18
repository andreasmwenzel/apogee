import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Replication } from '../../../src/cooperative/replication.ts'
import { required } from '../../../src/required.ts'
import { measure } from '../../../src/flight/sim.ts'
import { crossing } from './crossing.ts'
import { launch, command } from './mission.ts'

function chain(hz: number, warp: boolean, block: boolean, swap: boolean) {
  const { room, a, b, step } = crossing(21, 53, swap)
  const rep = new Replication(room)
  const contact = room.onContact
  const ticks: number[] = []
  room.onContact = (x, y, first) => {
    if (first) ticks.push(room.tick)
    contact?.(x, y, first)
  }
  const notifications: number[] = []
  function frame() {
    step()
    rep.publish(
      (m) => m.id === 3 && (!block || room.tick < 490 || room.tick >= 530),
      (_, msg) => {
        if (msg.contacts?.includes(3)) notifications.push(msg.tick)
      },
      hz,
    )
  }
  // Only use warp over whole groups of four steps. Contacts reset it.
  const host = required(room.members.get(1))
  function until(t: number) {
    while (room.tick < t) {
      const rate = warp && t - room.tick >= 4 ? 4 : 1
      if (room.rate !== rate) command(room, host, 'rate', rate)
      frame()
    }
  }
  until(60)
  until(490)
  const engine = required(b.released)[0]
  const c = launch(room, room.join(), true)
  const m = measure({ ...engine, b: b.b })
  Object.assign(c, {
    x: engine.x - 12 * m.ux,
    y: engine.y - 12 * m.uy,
    z: 12,
    vx: engine.vx,
    vy: engine.vy,
    vz: -40,
  })
  until(600)
  assert.equal(notifications.length, 1)
  if (block) assert.ok(notifications[0] >= 530)
  else assert.equal(notifications[0], ticks.at(-1))
  assert.ok(engine.hit && c.vz > -39.9)
  const hash = createHash('sha256')
    .update(
      JSON.stringify(
        [a, b, c].map((f) => [f.x, f.y, f.z, f.vx, f.vy, f.vz, f.rate, f.end, f.stages, f.released, f.wreck]),
      ),
    )
    .digest('hex')
  return { ticks, hash }
}
const reference = chain(10, false, false, false)
for (const hz of [5, 10, 30])
  for (const warp of [false, true])
    for (const block of [false, true])
      for (const swap of [false, true])
        assert.deepEqual(chain(hz, warp, block, swap), reference, JSON.stringify({ hz, warp, block, swap }))
console.log({ physicsCases: 4, deliveryCasesPerPhysicsCase: 6, ...reference })
