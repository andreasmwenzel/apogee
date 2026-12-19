// Mission time advances by 1/60 s for millions of ticks. 1/60 has no exact
// binary form, so plain addition drifts by about 0.5 s per simulated year and
// by a minute after ten. Kahan summation keeps the rounding remainder in `tc`
// and feeds it back, so `t` stays within one rounding step of the exact sum.
// Save `tc` with the flight so a restored clock continues identically.
export interface Clock {
  t: number
  tc?: number
}

export function advanceClock(c: Clock, dt: number) {
  const y = dt - (c.tc ?? 0)
  const t = c.t + y
  c.tc = t - c.t - y
  c.t = t
}

// Assign the clock outright and drop any remainder from the previous count.
export function setClock(c: Clock, t: number) {
  c.t = t
  delete c.tc
}
