import assert from 'node:assert/strict'
import test from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { massProperties } from '../src/flight/mass.ts'
import { required } from '../src/required.ts'
import { command, launch } from './harness/launch/mission.ts'
import { stationRun } from './harness/station/scenario.ts'
import { installStation } from './harness/station/station.ts'

void test('P8 owns the core, only the host can fire the sequence and every module keeps its ID', () => {
  const room = new FlightRoom(),
    host = room.join(),
    step = stationRun(room, host, 'station')
  const core = required(room.members.get(8))
  assert.equal(room.scenario?.owner, 8)
  const initial = room.debris.field(room.active())
  assert.equal(initial.size, 384)
  assert.equal(new Set([...initial.values()].map((f) => f.mount?.separator)).size, 4)
  command(room, core, 'triggerScenario')
  room.step(step)
  assert.equal(room.debris.detached.length, 0)
  command(room, host, 'triggerScenario')
  room.step(step)
  assert.equal(room.scenario?.remaining, 320)
  command(room, host, 'triggerScenario')
  for (let i = 0; i < 100; i++) room.step(step)
  assert.equal(room.scenario?.remaining, 0)
  assert.equal(room.debris.detached.length, 6)
  assert.equal(core.session.state.f?.end, undefined)
  const field = room.debris.field(room.active())
  assert.equal(field.size, 384)
  for (const [id, p] of field) {
    assert.equal(p.mount, undefined)
    assert.equal(p.piece, initial.get(id)?.piece)
    assert.equal(p.revision, 1)
  }
})
void test('precompiled modules match full rebuilds and decouplers conserve linear momentum', () => {
  function release(rebuild: boolean) {
    const room = new FlightRoom(),
      pilot = room.join(),
      core = launch(room, pilot, true)
    const s = installStation(room, pilot, core)
    const parts = s.rings.flat().map((m) => m.p)
    const origin = { vx: core.vx, vy: core.vy, vz: core.vz }
    for (const ring of s.rings) {
      for (const m of ring) assert.ok(m.parent < ring.length)
      s.release(rebuild)
    }
    for (const k of ['vx', 'vy', 'vz'] as const) {
      const impulse = parts.reduce(
        (sum, p) => sum + p.mass * (p[k] - origin[k]),
        massProperties(core).mass * (core[k] - origin[k]),
      )
      assert.ok(Math.abs(impulse) < 1e-5)
    }
    return parts
  }
  assert.deepEqual(release(false), release(true))
})

void test('the descending station waits for the host and detonates four tanks per ring in air', () => {
  const room = new FlightRoom(),
    pilot = room.join(),
    step = stationRun(room, pilot, 'descent')
  const owner = required(room.members.get(8)),
    core = required(owner.session.state.f)
  command(room, owner, 'triggerScenario')
  for (let i = 0; i < 900; i++) room.step(step)
  assert.ok(core.q > 0)
  assert.ok(Math.hypot(core.x, core.y, core.z) - core.b.R < 41000)
  const initial = room.debris.field(room.active())
  assert.equal(initial.size, 384)
  for (const { mount } of initial.values()) {
    const { x, y, z } = required(mount)
    assert.ok(Math.hypot(x, y, z) < 140)
  }
  command(room, pilot, 'triggerScenario')
  for (let i = 0; i < 96; i++) room.step(step)
  const field = [...room.debris.field(room.active()).values()]
  assert.equal(field.filter((f) => f.mount).length, 0)
  assert.equal(field.filter((f) => f.piece.hit != null).length, 24)
  assert.equal(field.filter((f) => f.piece.hit == null && required(f.piece.temperature) > 285).length, 360)
  assert.equal(room.scenario?.remaining, 0)
})
