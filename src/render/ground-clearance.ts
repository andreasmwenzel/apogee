import type { Flight } from '../flight/sim.ts'

// Both renderers pivot at mid-height. A tipped craft rests on its flank,
// so its origin is one hull radius above the deck at ninety degrees.
export function centerHeight(f: Flight | null | undefined, height: number) {
  if (!f?.landing && !f?.landed) return height / 2
  const cosine = Math.abs(Math.cos(f.pitch))
  return (cosine * height) / 2 + 1.04 * Math.abs(Math.sin(f.pitch))
}
