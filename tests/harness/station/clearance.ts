// Run one timing at a time so the long debris sweeps also fit small machines.
import { FlightRoom } from '../../../src/cooperative/room.ts'
import { command } from '../launch/mission.ts'
import { stationRun } from './scenario.ts'

const release = process.argv[2] ?? '0'
const seconds = Number(process.argv[3] ?? 480)
if ((release !== 'impact' && !/^\d+$/.test(release)) || !Number.isSafeInteger(seconds) || seconds < 1)
  throw Error('Expected release second or impact, then duration in seconds')

const room = new FlightRoom()
const pilot = room.join()
const run = stationRun(room, pilot, release === 'impact' ? 'crash' : 'flyby')
const first = new Map<string, number>()
room.onContact = (a, b) => {
  const pair = (a < 0 ? 'debris' : 'P' + a) + ' to P' + b
  if (!first.has(pair)) first.set(pair, room.tick / 60)
  // P1 can deliberately hit the mounted station or enter the cloud.
  if (b !== pilot.id || (a > 0 && a !== 8)) process.exitCode = 1
}
while (room.tick < seconds * 60) {
  if (room.tick === Number(release) * 60) command(room, pilot, 'triggerScenario')
  room.step(run)
}
console.log({ release, seconds, firstContactSeconds: Object.fromEntries(first) })
