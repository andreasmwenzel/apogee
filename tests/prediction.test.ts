import { FlightRoom } from '../src/cooperative/room.ts'
import { Replication } from '../src/cooperative/replication.ts'
import { launch, command } from './harness/launch/mission.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Prediction } from '../src/cooperative/prediction.ts'
import { createSession } from '../src/flight/session.ts'
import { track } from '../src/cooperative/model.ts'
import { required } from '../src/required.ts'
import { design } from '../src/vehicle/parts.ts'

function fixture() {
  const session = createSession()
  session.dispatch({ type: 'launch', value: { site: 2, config: design() } })
  function packet(ack: number, vessel = 1, rate = 1) {
    const state = session.snapshot()
    return {
      state,
      id: 1,
      host: 1,
      roster: [1],
      reason: '',
      stop: false,
      rate,
      tick: state.tick,
      ack,
      tracks: [track({ id: 1, vessel, f: required(session.state.f) })],
    }
  }
  const client = new Prediction()
  client.receive(packet(1))
  return { session, client, packet }
}
await test('checkpoint replay stages once and clears acknowledged inputs', () => {
  const { session, client, packet } = fixture()
  const stage = { type: 'stage' }
  const before = packet(1)
  client.advance(4)
  assert.ok(client.apply(2, stage))
  assert.equal(client.apply(2, stage), false)
  client.advance(12)
  const predicted = client.session.snapshot()
  for (let i = 0; i < 4; i++) {
    assert.equal(client.receive(before), 12)
    assert.deepEqual(client.session.snapshot(), predicted)
  }
  for (let i = 0; i < 4; i++) session.tick()
  session.dispatch(stage)
  client.receive(packet(2))
  assert.equal(client.outstanding, 0)
  assert.equal(client.apply(2, stage), false)
  assert.deepEqual(client.session.snapshot(), predicted)
  for (let i = 4; i < 12; i++) session.tick()
  assert.deepEqual(client.session.snapshot(), session.snapshot())
})
await test('rate changes reset prediction lead and new vessels discard old commands', () => {
  const { client, packet } = fixture()
  client.advance(20)
  client.apply(2, { type: 'stage' })
  client.receive(packet(1, 1, 4))
  assert.equal(client.tick, 0)
  assert.equal(client.outstanding, 1)
  client.receive(packet(1, 2, 4))
  assert.equal(client.outstanding, 0)
  assert.deepEqual(client.session.snapshot(), packet(1, 2).state)
})

await test('shared wreck keeps coasting between checkpoints without a local debris list', () => {
  const server = new FlightRoom(),
    owner = server.join()
  const f = launch(server, owner, true)
  command(server, owner, 'stage')
  assert.ok(f.released?.length)
  f.end = 'Impact'
  const client = new Prediction()
  new Replication(server).publish(
    () => true,
    (_, packet) => {
      client.receive(packet)
    },
    60,
  )
  assert.ok(client.session.state.f)
  assert.equal(client.session.state.f.released, undefined)
  const x = f.x
  for (let i = 0; i < 30; i++) server.step()
  client.advance(30)
  assert.notEqual(f.x, x)
  assert.equal(client.session.state.f.x, f.x)
  assert.equal(client.session.state.f.t, f.t)
})
