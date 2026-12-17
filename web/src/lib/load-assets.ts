// Download the game bundle without executing it or opening a solar system.
export async function loadAssets(signal: AbortSignal, report: (fraction: number) => void) {
  const manifest = await fetch('/flight-assets.txt', { signal })
  if (!manifest.ok) throw Error('Flight assets unavailable')
  const files = (await manifest.text()).trim().split('\n')
  let loaded = 0
  const complete = () => {
    if (!signal.aborted) report(++loaded / (files.length + 1))
  }
  await Promise.all([
    import('./rocket-preview').then(complete),
    ...files.map(async (path) => {
      const response = await fetch(path, { signal })
      if (!response.ok) throw Error('Unable to load ' + path)
      await response.arrayBuffer()
      complete()
    }),
  ])
}
