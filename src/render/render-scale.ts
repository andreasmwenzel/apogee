// Keep the sight, text and pointer coordinates at native CSS resolution.
// Change only the WebGL backing buffer after sustained slow or fast frames.
export function renderScale(
  renderer: { setPixelRatio(value: number): void },
  pixelRatio = window.devicePixelRatio || 1,
) {
  const ceiling = Math.min(1.5, pixelRatio)
  const floor = Math.min(0.65, ceiling)
  let ratio = ceiling,
    last: number | undefined,
    slow = 0,
    fast = 0
  renderer.setPixelRatio(ratio)
  return function sample(active: boolean, now = performance.now()) {
    const dt = now - (last ?? now)
    last = active ? now : undefined
    if (!active || !(dt > 0 && dt < 450)) {
      slow = fast = 0
      return
    }
    slow = dt > 45 ? slow + 1 : Math.max(0, slow - 2)
    fast = dt < 21 ? fast + 1 : 0
    let next = ratio
    if (slow >= 7) next = Math.max(floor, ratio * 0.8)
    if (fast >= 120) next = Math.min(ceiling, ratio * 1.1)
    if (next === ratio) return
    ratio = next
    renderer.setPixelRatio(ratio)
    slow = fast = 0
  }
}
