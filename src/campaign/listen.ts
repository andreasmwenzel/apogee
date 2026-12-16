// The mission controller aborts these listeners together when the pilot leaves.
export function missionListener(signal: AbortSignal, defaultCapture = false) {
  function listen<K extends keyof GlobalEventHandlersEventMap>(
    target: GlobalEventHandlers,
    type: K,
    fn: (event: GlobalEventHandlersEventMap[K]) => void,
    capture = defaultCapture,
  ) {
    target.addEventListener(type, fn, { capture, signal })
  }
  return listen
}
