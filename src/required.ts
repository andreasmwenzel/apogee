// Guard an invariant at the point where an optional resource becomes necessary.
export function required<T>(value: T | null | undefined, context = 'Required value is missing'): T {
  if (value == null) throw new Error(context)
  return value
}
