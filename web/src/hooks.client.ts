import type { HandleClientError } from '@sveltejs/kit/hooks'
import { report } from '../../src/hosted/browser-reports.ts'

export const handleError: HandleClientError = ({ kind, error }) => {
  if (kind !== 'unknown') return
  console.error(error)
  report('browser', 'web.navigation', error)
}
