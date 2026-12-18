// Measure the live room's serialized output before WebSocket framing.
import { FlightRoom } from '../../../server/cooperative.ts'
import { design } from '../../../src/vehicle/parts.ts'
import { required } from '../../../src/required.ts'

function trial(steering: boolean, sample = false) {
  const room = new FlightRoom()
  const bytes = Array<number>(8).fill(0)
  let last = ''
  let shapePackets = 0
  const crew = bytes.map((_, i) => {
    const member = room.join({
      bufferedAmount: 0,
      send(data: unknown) {
        if (typeof data !== 'string') return
        if (sample && !i) last = data
        bytes[i] += Buffer.byteLength(data)
        if (data.includes('"shapes"')) shapePackets++
      },
      ping() {},
      terminate() {},
    })
    room.input(member, { seq: 1, command: { type: 'launch', value: { site: 2, config: design() } } })
    return member
  })
  if (sample) {
    for (let i = 0; i < 12; i++) room.step()
    return last
  }
  const seconds = 10
  for (let frame = 0; frame < seconds * 60; frame++) {
    if (steering && frame % 30 === 0)
      for (const member of crew)
        room.input(member, { seq: member.ack + 1, command: { type: 'steer', value: frame % 60 ? -1 : 1 } })
    room.step()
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
