import { ConvexClient, ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'
import type { ServerResponse } from 'node:http'
import type { Identity } from './identity.ts'

export type Catalog = {
  pilot: string
  systems: { id: string; name: string; mode: 'career' | 'sandbox'; systemTime: number; selected: boolean }[]
}
export type Create = { name: string; mode: 'career' | 'sandbox' }
export type Select = { id: string }
export interface Systems {
  watch: (
    token: (force: boolean) => Promise<string | null>,
    update: (data: Catalog | null) => void,
    error: (reason: 'unavailable' | 'reconnect') => void,
  ) => () => void
  change: (identity: Identity, input: Create | Select) => Promise<boolean>
}

export function convexSystems(url: string): Systems {
  const list = makeFunctionReference<'query', Record<string, never>, Catalog | null>('systems:list')
  const create = makeFunctionReference<'mutation', Create, boolean>('systems:create')
  const select = makeFunctionReference<'mutation', Select, boolean>('systems:select')
  return {
    watch(token, update, error) {
      const client = new ConvexClient(url, { expectAuth: true, initialAuthTokenReuse: true })
      client.setAuth(
        ({ forceRefreshToken }) => token(forceRefreshToken),
        (ok) => {
          if (!ok) update(null)
        },
      )
      const unsubscribe = client.onUpdate(list, {}, update, () => error('unavailable'))
      // Drop the cached list on transport loss. EventSource will reconnect
      // through the session check and get a fresh authenticated result.
      const disconnect = client.subscribeToConnectionState((state) => {
        if (state.hasEverConnected && !state.isWebSocketConnected) error('reconnect')
      })
      return () => {
        disconnect()
        unsubscribe()
        void client.close()
      }
    },
    change(identity, input) {
      const db = new ConvexHttpClient(url)
      db.setAuth(identity.token)
      return 'id' in input ? db.mutation(select, input) : db.mutation(create, input)
    },
  }
}

// One subscription per login. Closing the last tab releases the Convex socket.
export function catalogFeed(
  store: Systems,
  viewId: string,
  signal: AbortSignal,
  token: (force: boolean) => Promise<string | null>,
) {
  const tabs = new Set<ServerResponse>()
  let stop: (() => void) | undefined
  let latest = ''
  function finish(event: string) {
    for (const tab of tabs) tab.end('event: ' + event + '\ndata: {}\n\n')
    tabs.clear()
    stop?.()
    stop = undefined
    latest = ''
  }
  signal.addEventListener('abort', () => finish('signedout'), { once: true })
  return (res: ServerResponse) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
    res.write('retry: 2000\n\n' + latest)
    tabs.add(res)
    const heartbeat = setInterval(() => res.write(': keepalive\n\n'), 20000)
    res.once('close', () => {
      clearInterval(heartbeat)
      if (tabs.delete(res) && !tabs.size) finish('idle')
    })
    stop ??= store.watch(
      token,
      (data) => {
        if (!data) return finish('signedout')
        latest = 'id: ' + viewId + '\ndata: ' + JSON.stringify(data) + '\n\n'
        for (const tab of tabs) tab.write(latest)
      },
      finish,
    )
  }
}
