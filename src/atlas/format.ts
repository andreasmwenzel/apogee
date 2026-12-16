const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
export function distance(m: number) {
  const size = Math.abs(m)
  if (size < 1000) return number.format(Math.round(m)) + ' m'
  if (size < 1e6) return number.format(m / 1000) + ' km'
  if (size < 1e9) return number.format(Math.round(m / 1000)) + ' km'
  return number.format(m / 1e9) + ' million km'
}
export function duration(seconds: number) {
  const s = Math.max(0, Math.round(seconds))
  const parts = [
    [Math.floor(s / 86400), 'd'],
    [Math.floor(s / 3600) % 24, 'h'],
    [Math.floor(s / 60) % 60, 'm'],
    [s % 60, 's'],
  ] as const
  const first = parts.findIndex(([n]) => n)
  if (first < 0) return '0 s'
  return parts
    .slice(first, first + 2)
    .filter(([n], i) => !i || n)
    .map(([n, unit]) => number.format(n) + ' ' + unit)
    .join(' ')
}
const day = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
// JavaScript dates end in the year 275760.
const valid = (t: number) => Number.isFinite(t) && Math.abs(t) <= 8.64e12
export const date = (t: number) => (valid(t) ? day.format(t * 1000) : 'Unknown date')
export const timeOfDay = (t: number) => (valid(t) ? clock.format(t * 1000) : '--:--:--')
export const stamp = (t: number) => (valid(t) ? `${date(t)}, ${timeOfDay(t).slice(0, 5)} UTC` : 'Unknown')
// World clocks start at the real date, then run ahead under time warp.
export function clockOffset(launch: number, real: number) {
  const ahead = launch - real
  if (!Number.isFinite(ahead)) return null
  if (Math.abs(ahead) < 60) return 'In step with real time'
  return `${duration(Math.abs(ahead))} ${ahead > 0 ? 'ahead of' : 'behind'} real time`
}
