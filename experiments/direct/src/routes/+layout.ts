import type { LayoutLoad } from './$types'

export const ssr = false
export const load: LayoutLoad = async ({ fetch }) => {
  const config = await fetch('/config')
  return { url: await config.text() }
}
