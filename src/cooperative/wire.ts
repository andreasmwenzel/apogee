import { distance, type Track } from './model.ts'
import type { Update } from './protocol.ts'
// Thin distant updates only at real time. Always publish changes of frame,
// configuration or phase. A full update also repairs dropped deltas.
export class Feed {
  prior = new Map<number, Track>()
  thin(msg: Pick<Update, 'id' | 'rate' | 'tracks' | 'state'>) {
    const owner = msg.tracks.find((t) => t.id === msg.id)
    if (!owner) return
    msg.tracks = msg.tracks.filter((t) => {
      const prev = this.prior.get(t.id)
      const speed = Math.hypot(t.vx - owner.vx, t.vy - owner.vy, t.vz - owner.vz)
      if (
        !msg.state &&
        msg.rate === 1 &&
        prev &&
        prev.vessel === t.vessel &&
        t.t - prev.t < 0.199 &&
        prev.body === t.body &&
        prev.fins === t.fins &&
        prev.stages === t.stages &&
        prev.status === t.status &&
        !!prev.power === !!t.power &&
        prev.gear === t.gear &&
        prev.landed === t.landed &&
        !!prev.packs === !!t.packs &&
        distance(t, owner) > 200 + speed
      )
        return false
      this.prior.set(t.id, t)
      return true
    })
  }
}
export class Samples {
  current = new Map<number, Track>()
  previous = new Map<number, Track>()
  receive(msg: Pick<Update, 'roster' | 'tracks' | 'contacts'>) {
    for (const id of this.current.keys())
      if (!msg.roster.includes(id)) {
        this.current.delete(id)
        this.previous.delete(id)
      }
    for (const t of msg.tracks) {
      const last = this.current.get(t.id)
      if (last?.vessel !== t.vessel || msg.contacts?.includes(t.id)) this.previous.delete(t.id)
      else if (last) this.previous.set(t.id, last)
      this.current.set(t.id, t)
    }
  }
}
