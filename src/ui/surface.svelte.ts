import { flushSync, mount, unmount, type Component } from 'svelte'
import type { AppState } from '../app/profile.ts'
import Surface from './Surface.svelte'

// Sample the mutable simulation at the HUD cadence. Keep immutable designs and
// celestial bodies by reference. Never install reactive proxies in the engine.
export function displayState(s: AppState): AppState {
  const f = s.f
  const walk = f?.walk && { ...f.walk, jump: f.walk.jump && { ...f.walk.jump } }
  return {
    ...s,
    fleet: { ...s.fleet },
    shared: s.shared && { ...s.shared },
    lab: { ...s.lab },
    evaMenu: walk && s.evaMenu?.walk === f?.walk && s.evaMenu ? { ...s.evaMenu, walk } : undefined,
    f: f && {
      ...f,
      walk,
      stages: f.stages.map((stage) => ({ ...stage })),
      node: f.node && { ...f.node },
      manualBurn: f.manualBurn && { ...f.manualBurn },
    },
  }
}

// Each surface owns one mount. Publishing a new frame preserves the local state
// of controls, including partially entered burns and a captured stage drag.
export function surface<Props extends Record<string, unknown>>(screen: Component<Props>) {
  let current: { target: HTMLElement; update: (props: Props) => void; destroy: () => void } | undefined
  function clear() {
    current?.destroy()
    current = undefined
  }
  function paint(target: HTMLElement, props: Props) {
    if (current?.target === target) {
      flushSync(() => current?.update(props))
      return
    }
    clear()
    let frame = $state.raw(props)
    const host: Component<{ screen: Component<Props>; read: () => Props }> = Surface
    const instance = mount(host, { target, props: { screen, read: () => frame } })
    current = {
      target,
      update(next) {
        frame = next
      },
      destroy() {
        void unmount(instance)
      },
    }
    flushSync()
  }
  return { paint, clear }
}
