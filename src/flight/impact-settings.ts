import { record } from '../validation.ts'

// Dimensionless unless labelled. Bounds also apply to recordings and room inputs.
export const impactControls = {
  restitution: { label: 'Bounce', min: 0, max: 1, step: 0.05 },
  recoil: { label: 'Rupture energy', min: 0, max: 1, step: 0.01 },
  crush: { label: 'Crush absorption', min: 0, max: 1, step: 0.05 },
  strength: { label: 'Joint strength ×', min: 0.1, max: 3, step: 0.1 },
  kick: { label: 'Ejection m/s', min: 0, max: 15, step: 0.5 },
  drag: { label: 'Debris drag', min: 0, max: 2, step: 0.05 },
  lifetime: { label: 'Ground cleanup age s', min: 5, max: 300, step: 5 },
}
export type ImpactSettings = { [K in keyof typeof impactControls]: number }
export const impactKeys = Object.keys(impactControls).filter((k): k is keyof ImpactSettings =>
  Object.hasOwn(impactControls, k),
)
export const impactDefaults: ImpactSettings = Object.freeze({
  restitution: 0.2,
  recoil: 0.05,
  crush: 0.65,
  strength: 1,
  kick: 5,
  drag: 0.6,
  lifetime: 120,
})

export function validImpactSettings(value: unknown): value is ImpactSettings {
  return (
    record(value) &&
    Object.keys(value).length === impactKeys.length &&
    impactKeys.every((k) => {
      const n = value[k],
        { min, max } = impactControls[k]
      return typeof n === 'number' && n >= min && n <= max
    })
  )
}
