import { geometry } from './assembly.ts'
import type { Design } from './parts.ts'

// Flight treats the blueprint and each replacement hull as immutable. Only
// retain its latest stack, so a long staging sequence can't pin every prefix.
const layouts = new WeakMap<Design, { retained: number; layout: ReturnType<typeof geometry> }>()

export function resolvedGeometry(config: Design, retained: number) {
  const cached = layouts.get(config)
  if (cached?.retained === retained) return cached.layout
  const layout = geometry(config, retained)
  layouts.set(config, { retained, layout })
  return layout
}
