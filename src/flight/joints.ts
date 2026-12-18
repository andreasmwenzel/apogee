interface Mount {
  dry: number
  impact: number
  diameter: number
}
export function partRadius(p: Mount) {
  return p.diameter / 2
}
// Assumed duration of a single hard strike, independent of solver rate.
// Equivalent mean loads, not measured peaks. Trial mounts yield over 20 mm.
export const pulse = 0.012
const travel = 0.02

function rating(a: Mount, b: Mount) {
  const force = Math.min(a.dry * a.impact, b.dry * b.impact) / pulse
  return { force, work: (force * travel) / 2 }
}

export function mountLoad(a: Mount, b: Mount, axial: number, shear: number, bend: number, strength = 1) {
  const radius = Math.min(partRadius(a), partRadius(b))
  const base = rating(a, b),
    force = base.force * strength,
    work = base.work * strength
  const components = [Math.abs(axial), 1.4 * Math.abs(shear), Math.abs(bend) / radius]
  const mode = ['Axial', 'Shear', 'Bending'][components.indexOf(Math.max(...components))]
  const ratio = Math.hypot(...components) / (force * pulse)
  return { force, work, ratio, mode }
}
