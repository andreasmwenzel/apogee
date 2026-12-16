// Saves predate free-form assembly. Read individual fields without trusting nested data.
export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const list = (value: unknown): value is unknown[] => Array.isArray(value)
export const integer = (value: unknown): value is number => Number.isInteger(value)
export const finite = (value: unknown): value is number => Number.isFinite(value)
