// An unrendered solo flight with a separated engine field. Measure the
// complete tick separately from visibility queries and local persistence.
import assert from 'node:assert/strict'
import { required } from '../../src/required.ts'
import { registry } from '../../src/fleet/registry.ts'
import { soloDebris } from '../../src/fleet/debris.ts'
import { departure } from './debris-fleet.ts'
import { crossing } from './launch/crossing.ts'
const source = crossing()
for (let i = 0; i < 180; i++) source.step()
const engine = required(source.b.released)[0]
function summary(times: number[]) {
  times.sort((a, b) => a - b)
  return {
    mean: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(4),
    p99: +times[Math.floor(times.length * 0.99)].toFixed(4),
  }
}
for (const near of [false, true])
  for (const count of near ? [128, 512, 1024] : [0, 32, 128, 512, 1024]) {
    const { db, board } = departure()
    const { world, pilot } = board()
    const f = required(pilot.state.f)
    const group = world.debris.groups[0]
    const entry = required(world.find(group.source.id))
    const pieces = group.save.released
    pieces.length = 0
    for (let i = 0; i < count; i++)
      pieces.push({
        ...engine,
        serial: i + 1,
        force: 0,
        x: f.x + (near ? 1 : 10) * (i % 32),
        y: f.y + (near ? 1 : 10) * Math.floor(i / 32),
        z: f.z + (near ? 25 : 500 + i),
        vx: f.vx,
        vy: f.vy,
        vz: f.vz,
      })
    required(entry.debris).next = count + 1
    world.store(pilot)
    const ticks: number[] = [],
      frames: number[] = [],
      saves: number[] = [],
      loads: number[] = []
    for (let i = -120; i < 600; i++) {
      const t = performance.now()
      pilot.tick()
      const v = performance.now()
      const mapped = soloDebris(world.debris, f, true)
      const end = performance.now()
      assert.equal(mapped?.length ?? 0, count)
      if (i >= 0) {
        ticks.push(v - t)
        frames.push(end - v)
      }
      if (i >= 0 && i % 60 === 0) {
        const a = performance.now()
        assert.ok(world.store(pilot))
        const b = performance.now()
        const restored = registry(db)
        loads.push(performance.now() - b)
        saves.push(b - a)
        assert.equal(restored.debris.groups[0]?.save.released.length ?? 0, count)
      }
    }
    const warp: number[] = []
    pilot.state.warp = 100
    for (let i = 0; i < 20; i++) {
      const t = performance.now()
      pilot.tick()
      warp.push(performance.now() - t)
    }
    console.log(
      JSON.stringify({
        count,
        near,
        warp: pilot.state.warp,
        warpMs: summary(warp),
        tickMs: summary(ticks),
        viewMs: summary(frames),
        saveMs: summary(saves),
        loadMs: summary(loads),
        bytes: Buffer.byteLength(JSON.stringify(entry)),
      }),
    )
  }
