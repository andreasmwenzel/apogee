import type { FunctionArgs } from 'convex/server'
import { ConvexHttpClient } from 'convex/browser'
import { beginUpload, commitUpload, readSnapshot } from './api.ts'
import type { openPlay } from './play.ts'

export function cloud(play: NonNullable<Awaited<ReturnType<typeof openPlay>>>) {
  const { run, url, system } = play
  let receipt: { operation: string; expires: number; args: FunctionArgs<typeof commitUpload> } | undefined
  async function client() {
    const token = await fetch('/token', {
      method: 'POST',
      headers: play.headers,
      signal: AbortSignal.timeout(8000),
    })
    if (!token.ok) throw Error('Session expired')
    const c = new ConvexHttpClient(url)
    c.setAuth(await token.text())
    return c
  }
  return {
    ...(system.developerMode && { developerMode: true }),
    namespace: url + '/' + system.playerId + '/' + system.id,
    revision: system.revision,
    head: system.head,
    async read(operation?: string, revision?: number) {
      return (await client()).mutation(readSnapshot, { run, operation, revision })
    },
    async send(operation: string, json: string, base: number) {
      const c = await client()
      if (receipt?.operation === operation && Date.now() < receipt.expires) {
        const revision = await c.mutation(commitUpload, receipt.args)
        receipt = undefined
        if (revision !== null) return revision
      }
      const bytes = new TextEncoder().encode(json)
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
      const start = await c.mutation(beginUpload, { run, operation, base, digest, bytes: bytes.length })
      if (start.revision !== undefined) return start.revision
      if (!start.url || !start.intent) return null
      const response = await fetch(start.url, {
        method: 'POST',
        credentials: 'omit',
        signal: AbortSignal.timeout(20000),
        body: new Blob(['apogee-1 ' + start.intent + '\n', bytes], { type: 'application/octet-stream' }),
      })
      if (!response.ok) throw Error('Upload failed')
      const result: unknown = await response.json()
      if (
        !result ||
        typeof result !== 'object' ||
        !('storageId' in result) ||
        typeof result.storageId !== 'string'
      )
        throw Error('Missing receipt')
      receipt = {
        operation,
        expires: Date.now() + 240000,
        args: { run, intent: start.intent, file: result.storageId },
      }
      const revision = await c.mutation(commitUpload, receipt.args)
      receipt = undefined
      return revision
    },
  }
}
