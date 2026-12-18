import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HostFlight, type HostSave } from '../src/cooperative/host.ts'
import type { HostStatus } from '../src/cooperative/protocol.ts'
import { design, starter } from '../src/vehicle/parts.ts'
import { required } from '../src/required.ts'

function step(flight: HostFlight) {
  for (let i = 0; i < 6; i++) flight.step()
}
function connect(flight: HostFlight, pilot: string) {
  let status: HostStatus | undefined
  let sequence = 0
  const peer = flight.connect(pilot, pilot, pilot === 'Jo', (msg) => {
    if (status?.generation !== msg.authority?.generation) sequence = 0
    status = msg.authority
  })
  step(flight)
  function command(type: string, value?: unknown) {
    const packet = { seq: ++sequence, generation: required(status).generation, command: { type, value } }
    peer.input(packet)
    return packet
  }
  return {
    ...peer,
    command,
    get status() {
      return required(status)
    },
    launch: () => command('launch', { site: 2, config: design() }),
  }
}

await test('host loss freezes the whole room until persistence recovers and guests retain throttle', async () => {
  const saves: HostSave[] = []
  let offline = false
  const flight = new HostFlight('sky', 10, async (data) => {
    if (offline) throw Error('Offline')
    saves.push(structuredClone(data))
  })
  const host = connect(flight, 'Jo')
  const guest = connect(flight, 'Sol')
  host.launch()
  guest.launch()
  guest.command('throttle', 0.85)
  await guest.disconnect()
  step(flight)
  const f = required(flight.room.members.get(2)?.session.state.f)
  assert.equal(f.throttle, 0.85)
  const t = f.t
  const old = host.command('control', 2)
  step(flight)
  assert.ok(f.t > t)
  assert.equal(host.status.launch, false)
  assert.ok(host.status.segment)
  const back = connect(flight, 'Sol')
  back.command('throttle', 0)
  assert.equal(f.throttle, 0.85)
  host.command('throttle', 0.5)
  host.input({ ...old, command: { type: 'throttle', value: 0 } })
  assert.equal(f.throttle, 0.5)
  host.command('control', 1)
  step(flight)
  back.command('throttle', 0.75)
  assert.equal(f.throttle, 0.75)
  await flight.save()
  offline = true
  await host.disconnect()
  assert.equal(flight.saved, false)
  const tick = flight.room.tick
  step(flight)
  assert.equal(flight.room.tick, tick)
  assert.equal(back.status.frozen, true)
  offline = false
  await flight.save()
  const saved = required(saves.at(-1))
  assert.equal(saved.current.tick, tick)
  const restart = new HostFlight('sky', 100, async () => {}, saved)
  step(restart)
  assert.equal(restart.room.tick, tick)
  assert.equal(restart.room.members.get(2)?.session.state.f?.throttle, 0.75)
  connect(restart, 'Jo')
  assert.equal(restart.room.tick, tick + 6)
})

await test('launch and segment are whole-room targets and a stale confirmation cannot rewind', async () => {
  const revisions: boolean[] = []
  const flight = new HostFlight('sky', 10, async (_, rewind) => {
    revisions.push(rewind)
  })
  const host = connect(flight, 'Jo')
  const guest = connect(flight, 'Sol')
  const tick = flight.room.tick
  host.launch()
  step(flight)
  guest.launch()
  host.command('revert', 'launch')
  step(flight)
  const warning = required(host.status.warning)
  assert.match(warning.message, /Sol/)
  assert.match(warning.message, /Jo/)
  assert.equal(guest.status.warning, undefined)
  host.command('cancelRestore', warning.token)
  step(flight)
  assert.ok(!flight.paused)
  host.command('revert', 'segment')
  step(flight)
  host.command('confirmRestore', warning.token)
  assert.ok(flight.paused)
  host.command('confirmRestore', required(host.status.warning).token)
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(flight.room.tick, tick)
  assert.ok(flight.room.members.get(1)?.session.state.f)
  assert.equal(flight.room.members.get(2)?.session.state.f, null)
  assert.ok(flight.snapshot().launchSnapshot)
  step(flight)
  host.command('revert', 'launch')
  step(flight)
  host.command('confirmRestore', required(host.status.warning).token)
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(flight.room.tick, tick)
  assert.equal(flight.room.members.get(1)?.session.state.f, null)
  assert.equal(flight.snapshot().segmentSnapshot, undefined)
  assert.equal(revisions.filter(Boolean).length, 2)
})
await test('the server gates Host launches and restores Career research with the room', async () => {
  const flight = new HostFlight('sky', 1, async () => {}, undefined, true)
  const pilot = connect(flight, 'Jo')
  pilot.launch()
  assert.equal(flight.room.active().length, 0)
  pilot.command('launch', { site: 2, config: design(starter), tier: 7 })
  assert.equal(flight.room.active().length, 1)
  assert.equal(flight.room.lab?.launches, 1)
  const saved = flight.snapshot()
  const restored = new HostFlight('sky', 1, async () => {}, saved, true)
  assert.deepEqual(restored.room.lab, flight.room.lab)
  assert.equal(saved.targets.find((t) => t.id === saved.launchSnapshot)?.frame.lab?.launches, 0)
})
