// Measure the live room's serialized output before WebSocket framing.
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { design } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'

import { Replication } from '../../../src/cooperative/replication.ts'
function trial(steering: boolean, sample = false) {
  const room = new FlightRoom()
  const bytes = Array<number>(8).fill(0)
  let last = ''
  let shapePackets = 0
  const replication = new Replication(room)
  function step() {
    room.step()
    replication.publish(
      () => true,
      (m, msg) => {
        const i = m.id - 1
        const data = JSON.stringify(msg)
        if (sample && !i) last = data
        bytes[i] += Buffer.byteLength(data)
        if (msg.shapes) shapePackets++
      },
    )
  }
  const crew = bytes.map(() => {
    const member = room.join()
    room.input(member, { seq: 1, command: { type: 'launch', value: { site: 2, config: design() } } })
    return member
  })
  if (sample) {
    for (let i = 0; i < 12; i++) step()
    return last
  }
  const seconds = 10
  for (let frame = 0; frame < seconds * 60; frame++) {
    if (steering && frame % 30 === 0)
      for (const member of crew)
        room.input(member, { seq: member.ack + 1, command: { type: 'steer', value: frame % 60 ? -1 : 1 } })
    step()
  }
  return {
    seconds,
    steering,
    shapePackets,
    flying: crew.filter((m) => !required(m.session.state.f).end).length,
    meanBytesPerPilotSecond: Math.round(bytes.reduce((a, b) => a + b, 0) / bytes.length / seconds),
    maxBytesPerPilotSecond: Math.max(...bytes) / seconds,
  }
}
if (process.argv.includes('--packet')) console.log(trial(false, true))
else console.log(JSON.stringify([trial(false), trial(true)]))
