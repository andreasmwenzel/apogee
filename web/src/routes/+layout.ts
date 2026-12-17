import { error, redirect } from '@sveltejs/kit'
import { startReports, watchErrors } from '../../../src/hosted/browser-reports.ts'
import type { LayoutLoad } from './$types'
export const ssr = false

export const load = (async ({ fetch, url }) => {
  const response = await fetch('/session', { cache: 'no-store' })
  // An expected error. The server has already reported its own failure.
  if (!response.ok) error(503, 'Could not check the pilot session')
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
  startReports('reports' in session ? session.reports : undefined)
  watchErrors()
  return { session: { view: session.view, url: session.url } }
}) satisfies LayoutLoad
