import type { ControlAxis, Host } from './controllers.ts'

type InputId = string | number
export const axes: Partial<Record<string, [ControlAxis, number]>> = {
  forward: ['surge', 1],
  aft: ['surge', -1],
  port: ['heave', -1],
  starboard: ['heave', 1],
  dorsal: ['slide', -1],
  ventral: ['slide', 1],
  jetUp: ['lift', 1],
  jetDown: ['lift', -1],
  a: ['steer', -1],
  d: ['steer', 1],
  q: ['yaw', 1],
  e: ['yaw', -1],
  j: ['bank', -1],
  l: ['bank', 1],
  w: ['trim', 1],
  s: ['trim', -1],
}
export const aliases: Partial<Record<string, string>> = {
  arrowleft: 'a',
  arrowright: 'd',
  arrowup: 'w',
  arrowdown: 's',
}
export const translationPad = [
  ['forward', 'H', 'Forward', 'Fwd'],
  ['dorsal', 'I', 'Up', '↑'],
  ['aft', 'N', 'Back', 'Aft'],
  ['port', 'J', 'Left', '←'],
  ['ventral', 'K', 'Down', '↓'],
  ['starboard', 'L', 'Right', '→'],
] as const
export const translations: Partial<Record<string, string>> = Object.fromEntries(
  translationPad.map(([action, key]) => [key.toLowerCase(), action]),
)
export const buttons: Partial<Record<string, string>> = {
  ...Object.fromEntries(translationPad.map(([action]) => [action, action])),
  jetUp: 'jetUp',
  jetDown: 'jetDown',
  walkUp: 'w',
  walkDown: 's',
  walkLeft: 'a',
  walkRight: 'd',
  ccw: 'a',
  cw: 'd',
  yawL: 'q',
  yawR: 'e',
  rollL: 'j',
  rollR: 'l',
}

// Keys and touch buttons can hold the same axis at the same time.
export function heldControls({ s, send }: Host<'s' | 'send'>) {
  const pressed = new Map<InputId, { type: ControlAxis; value: number }>()
  let pendingThrottle: { id: string; timer: ReturnType<typeof setTimeout> } | null = null
  function hold(key: string, id: InputId) {
    const axis = axes[key]
    if (!axis) return
    const [type, value] = axis
    pressed.set(id, { type, value })
    send(type, value)
  }
  function release(id: InputId) {
    if (pendingThrottle?.id === id) cancelThrottle()
    const key = pressed.get(id)
    if (!key) return
    pressed.delete(id)
    send(key.type, [...pressed.values()].findLast((v) => v.type === key.type)?.value || 0)
  }
  function cancelThrottle() {
    clearTimeout(pendingThrottle?.timer)
    pendingThrottle = null
  }
  function flightThrottle(e: KeyboardEvent) {
    const id = e.code
    const flight = s.f,
      vessel = s.shared?.vessel
    const active = () =>
      s.view === 'pad' &&
      (vessel === undefined ? s.f === flight : s.shared?.vessel === vessel) &&
      s.f &&
      !s.pause &&
      !s.f.landed &&
      !s.f.docked &&
      !s.f.capsule &&
      !s.f.eva
    if (e.repeat || !active()) return
    // Give Shift+H and browser shortcuts a chance to resolve before a
    // modifier alone takes manual control and cancels a guided burn.
    cancelThrottle()
    const timer = setTimeout(() => {
      pendingThrottle = null
      if (active()) hold(id === 'ShiftLeft' ? 'w' : 's', id)
    }, 85)
    pendingThrottle = { id, timer }
  }
  function releaseAll() {
    cancelThrottle()
    for (const id of pressed.keys()) release(id)
  }
  return { hold, release, releaseAll, flightThrottle }
}
