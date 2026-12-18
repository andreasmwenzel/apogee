// One ordered downlink. Drain a virtual socket at 5 Mbit/s and apply the
// hosted server's bufferedAmount gate. No TCP congestion control or GPU.
import assert from 'node:assert/strict'
import { Prediction } from '../../../src/cooperative/prediction.ts'
import { isUpdate } from '../../../src/cooperative/protocol.ts'
import { required } from '../../../src/required.ts'
import { fixture } from './debris-field.ts'
import { percentile, scenario } from './network.ts'

function trial(mode: 'quiet' | 'hit' | 'expiry', protocol: 'current' | 'retain' | 'delta', loss: boolean) {
  const { room, rep, ships, inject } = fixture()
  // Leave room for the struck ship to release additional parts.
  inject(1008, mode)
  const retention = protocol !== 'current'
  let seed = 42
  const tickMs = 1000 / 60,
    perMs = 625,
    rtt = mode === 'hit' ? 150 : 80
  let free = 0,
    last = 0,
    skipped = 0,
    hitAt = 0,
    visible = 0,
    bytes = 0
  const arrivals: number[] = [],
    reconcile: number[] = []
  const client = new Prediction()
  const onContact = room.onContact
  room.onContact = (a, b, first) => {
    hitAt = room.tick * tickMs
    onContact?.(a, b, first)
  }
  for (let i = 1; i <= 600; i++) {
    if (i === 181 && mode === 'hit') {
      const f = ships[1],
        p = required(ships[0].released)[0]
      Object.assign(p, { x: f.x, y: f.y + 12, z: 4, vx: f.vx, vy: f.vy, vz: -120 })
    }
    room.step()
    const now = i * tickMs
    rep.publish(
      (m) => {
        if (m.id !== 2) return false
        if ((free - now) * perMs > 262144) {
          skipped++
          return false
        }
        return true
      },
      (_, msg) => {
        // Size-only lower bounds. Retain coasting pieces and expire locally.
        // Delta also replaces the full contact field with the struck piece
        // and any newly detached bodies. This fixture has one forced hit.
        const original = JSON.stringify(msg)
        if (retention && arrivals.length && (!msg.contacts || protocol === 'delta')) {
          if (msg.state?.flight) delete msg.state.flight.released
          for (const s of msg.shapes ?? []) {
            if (msg.contacts && s.id === 1) s.released = s.released?.slice(0, 1)
            else delete s.released
          }
          if (msg.contacts && msg.state?.flight) msg.state.flight.released = ships[1].released?.slice(126)
        }
        const n = Buffer.byteLength(retention ? JSON.stringify(msg) : original)
        bytes += n
        free = Math.max(now, free) + n / perMs
        let arrival = free + rtt / 2
        if (loss)
          for (let j = 0; j < n; j += 1200) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
            if (seed / 2 ** 32 < 0.01) arrival = Math.max(arrival, free + rtt * 1.5)
          }
        last = Math.max(last, arrival)
        arrivals.push(last)
        if (msg.contacts && !visible) visible = last
        if (!retention && msg.state) {
          const data: unknown = JSON.parse(original)
          assert.ok(isUpdate(data))
          const start = performance.now()
          client.receive(data)
          reconcile.push(performance.now() - start)
        }
      },
    )
  }
  const gaps = arrivals.slice(1).map((v, i) => v - arrivals[i])
  if (mode === 'hit') assert.ok(hitAt && visible)
  console.log(
    JSON.stringify({
      mode,
      protocol,
      loss,
      bytes,
      skipped,
      firstMs: arrivals[0],
      gapP95: percentile(gaps, 0.95),
      maxGap: Math.max(...gaps),
      hitMs: visible - hitAt,
      restoreP95: percentile(reconcile, 0.95),
    }),
  )
}
for (const mode of ['quiet', 'expiry', 'hit'] as const)
  for (const protocol of ['current', 'retain', 'delta'] as const) {
    if (protocol === 'delta' && mode !== 'hit') continue
    for (const loss of [false, true]) trial(mode, protocol, loss)
  }
for (const kind of ['stage', 'breakup', 'contact'] as const) {
  const r = scenario(kind, { name: 'outage', latency: 150, jitter: 30, stall: 500 }, 42)
  console.log(
    JSON.stringify({
      kind,
      staleMs: r.staleMs,
      ackMs: r.ackMs,
      maxCorrection: r.maxCorrection,
      freshP95: r.freshP95,
    }),
  )
}
