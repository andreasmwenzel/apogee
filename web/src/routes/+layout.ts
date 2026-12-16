import { redirect } from '@sveltejs/kit'
import type { LayoutLoad } from './$types'
export const ssr = false

export const load = (async ({ fetch, url }) => {
  const response = await fetch('/session', { cache: 'no-store' })
  if (!response.ok) throw Error('Could not check the pilot session')
  const session: unknown = await response.json()
  if (!session) {
    // The cookie can expire between loading the static shell and this request.
    if (url.pathname !== '/') redirect(303, '/')
    return { session: null }
  }
  if (
    typeof session !== 'object' ||
    !('view' in session) ||
    typeof session.view !== 'string' ||
    !('url' in session) ||
    typeof session.url !== 'string'
  )
    throw Error('Invalid session')
  return { session: { view: session.view, url: session.url } }
}) satisfies LayoutLoad
