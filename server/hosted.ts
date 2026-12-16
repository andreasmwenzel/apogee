import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import sirv from 'sirv'
import { serveFleet } from './fleet.ts'
import { catalogFeed, type Create, type Select, type Systems } from './systems.ts'
import { accountPage } from './account-page.ts'
import type { Accounts, Identity, Player } from './identity.ts'

type Session = {
  identity: Identity
  viewId: string
  feed?: ReturnType<typeof catalogFeed>
  close: AbortController
  refreshing?: Promise<void>
  deadline: number
}

function cookie(request: IncomingMessage, key: string) {
  return (
    request.headers.cookie
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(key + '='))
      ?.slice(key.length + 1) ?? ''
  )
}

function redirect(res: ServerResponse, location: string) {
  res.writeHead(303, { Location: location }).end()
}

function page(res: ServerResponse, status: number, player?: Player, message?: string) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(accountPage(player, message))
}

export function hostedServer(origin: string, accounts: Accounts, systems?: Systems) {
  const url = new URL(origin)
  if (
    origin !== url.origin ||
    (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))
  )
    throw new Error('Use a canonical HTTPS origin or local development URL')
  const secure = url.protocol === 'https:'
  const sessionKey = secure ? '__Host-apogee' : 'apogee'
  const loginKey = sessionKey + '-login'
  const sessions = new Map<string, Session>()
  let serve: ReturnType<typeof sirv> | undefined
  const lifetime = 8 * 60 * 60
  function setCookie(key: string, value: string, seconds: number) {
    return (
      key + '=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + seconds + (secure ? '; Secure' : '')
    )
  }
  function end(id: string) {
    const session = sessions.get(id)
    sessions.delete(id)
    session?.close.abort()
  }
  function find(id: string) {
    const session = sessions.get(id)
    if (!session || session.deadline <= Date.now()) {
      end(id)
      return
    }
    return session
  }
  async function renew(id: string, session: Session) {
    const before = session.identity
    try {
      const next = await accounts.refresh(before)
      if (
        !next ||
        next.subject !== before.subject ||
        next.sessionId !== before.sessionId ||
        next.expires <= Date.now() ||
        !(await accounts.current(next))
      )
        return end(id)
      session.identity = next
    } catch {
      end(id)
    } finally {
      session.refreshing = undefined
    }
  }
  async function active(id: string, rejectedToken?: string) {
    const session = find(id)
    if (!session) return
    if (session.identity.token === rejectedToken || session.identity.expires <= Date.now() + 30000) {
      session.refreshing ??= renew(id, session)
      await session.refreshing
    }
    return find(id)
  }
  const sweep = setInterval(() => {
    for (const id of sessions.keys()) void active(id)
  }, 15000)
  sweep.unref()

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    if (req.headers.host !== url.host) return res.writeHead(400).end()
    const { pathname, searchParams } = new URL(req.url ?? '/', origin)
    const id = cookie(req, sessionKey)
    if (req.method === 'POST') {
      if (req.headers.origin !== origin) return res.writeHead(403).end()
      if (pathname === '/logout') {
        const session = find(id)
        end(id)
        res.setHeader('Set-Cookie', [setCookie(sessionKey, '', 0), setCookie(loginKey, '', 0)])
        return redirect(res, session ? accounts.logout(session.identity) : '/')
      }
      if (pathname !== '/account' && pathname !== '/systems') return res.writeHead(404).end()
    } else if (req.method !== 'GET') return res.writeHead(405).end()
    if (pathname === '/login') {
      const { url: location, state, codeVerifier } = await accounts.begin()
      res.setHeader('Set-Cookie', setCookie(loginKey, state + '.' + codeVerifier, 300))
      return redirect(res, location)
    }
    if (pathname === '/callback') {
      const [state, verifier] = cookie(req, loginKey).split('.')
      const code = searchParams.get('code')
      res.setHeader('Set-Cookie', setCookie(loginKey, '', 0))
      if (!state || state !== searchParams.get('state') || !verifier || !code)
        return page(res, 400, undefined, 'Sign-in expired. Please try again.')
      const identity = await accounts.finish(code, verifier)
      if (!identity || !(await accounts.signIn(identity)))
        return page(res, 403, undefined, 'This account has not been admitted to Apogee.')
      end(id)
      const key = randomBytes(32).toString('hex')
      sessions.set(key, {
        identity,
        viewId: randomBytes(16).toString('hex'),
        close: new AbortController(),
        deadline: Date.now() + lifetime * 1000,
      })
      res.setHeader('Set-Cookie', [setCookie(loginKey, '', 0), setCookie(sessionKey, key, lifetime)])
      return redirect(res, '/account')
    }
    const session = await active(id)
    if (!session) {
      if (pathname === '/') return page(res, 200)
      return res.writeHead(401).end('Sign in to Apogee at /')
    }
    if (pathname === '/') return redirect(res, '/account')
    let form: URLSearchParams | undefined
    if (req.method === 'POST') {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += String(chunk)
        if (body.length > 1024) return res.writeHead(413).end()
      }
      if (session.close.signal.aborted) return res.writeHead(401).end()
      form = new URLSearchParams(body)
    }
    if (pathname === '/systems' || pathname === '/systems/events') {
      if (!systems) return res.writeHead(404).end()
      if (form) {
        if (form.get('view') !== session.viewId) return res.writeHead(403).end()
        const name = form.get('name')?.trim()
        const mode = form.get('mode')
        const selected = form.get('id')
        const input: Create | Select | null = selected
          ? { id: selected }
          : name && name.length <= 40 && !/\p{Cc}/u.test(name) && (mode === 'career' || mode === 'sandbox')
            ? { name, mode }
            : null
        if (!input) return res.writeHead(400).end()
        const changed = await systems.change(session.identity, input)
        return res.writeHead(changed ? 204 : 400).end()
      }
      if (pathname === '/systems/events') {
        const previous = req.headers['last-event-id']
        if (previous && previous !== session.viewId) return res.writeHead(204).end()
        if (!session.feed) {
          let issued: string | undefined
          session.feed = catalogFeed(systems, session.viewId, session.close.signal, async (force) => {
            const current = await active(id, force ? issued : undefined)
            issued = current?.identity.token
            return issued ?? null
          })
        }
        return session.feed(res)
      }
      req.url = '/systems/index.html'
    }
    if (pathname === '/account') {
      let player: Player | null
      if (form) {
        const name = form.get('name')?.trim()
        if (!name || name.length > 32 || /\p{Cc}/u.test(name))
          return res.writeHead(400).end('Invalid display name')
        player = await accounts.rename(session.identity, name)
      } else player = await accounts.current(session.identity)
      if (!player) {
        end(id)
        return page(res, 403, undefined, 'Access is closed for this account.')
      }
      return page(res, 200, player, req.method === 'POST' ? 'Display name saved.' : '')
    }
    if (pathname === '/play') req.url = '/index.html'
    serve ??= sirv('dist')
    serve(req, res)
  }
  const server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) page(res, 503, undefined, 'Account service unavailable. Please try again.')
      else res.destroy()
    })
  })
  serveFleet(server, (req) => {
    const session = find(cookie(req, sessionKey))
    if (req.headers.origin === origin && session && session.identity.expires > Date.now())
      return session.close.signal
  })
  server.once('close', () => clearInterval(sweep))
  return server
}
