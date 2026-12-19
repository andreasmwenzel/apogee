import { text } from 'node:stream/consumers'
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import sirv from 'sirv'
import { startPlay } from './clock.ts'
import { hostFlights } from './host-flight.ts'
import { serveFleet } from './fleet.ts'
import type { Accounts, Identity } from './identity.ts'
import type { ServerReports } from './reports.ts'

type Session = {
  play?: Extract<Awaited<ReturnType<typeof startPlay>>, { run: string }>
  identity: Identity
  viewId: string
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

function failure(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message)
}

// Name a request without its query, which can carry sign-in codes and flight state.
function route({ method, url = '/' }: IncomingMessage) {
  const path = url.split('?')[0]
  const known = [
    '/',
    '/login',
    '/callback',
    '/logout',
    '/session',
    '/token',
    '/play',
    '/account',
    '/systems',
    '/admin',
  ]
  return method + ' ' + ([...known, '/system/open', '/system/save', '/pilot'].includes(path) ? path : 'asset')
}

export function hostedServer(origin: string, accounts: Accounts, convexUrl: string, reports?: ServerReports) {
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
  // Static app code is public. All private data comes from authenticated Convex queries.
  let web: ReturnType<typeof sirv> | undefined
  let game: ReturnType<typeof sirv> | undefined
  const lifetime = 8 * 60 * 60
  function setCookie(key: string, value: string, seconds: number) {
    return (
      key + '=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + seconds + (secure ? '; Secure' : '')
    )
  }
  async function end(id: string, replacement?: Identity) {
    const session = sessions.get(id)
    sessions.delete(id)
    session?.close.abort()
    if (session && session.identity.sessionId !== replacement?.sessionId) {
      try {
        await accounts.revoke(session.identity)
      } catch (error) {
        reports?.report('session.revoke', error)
        console.warn('Session ended locally. Could not revoke its remaining access token.')
      }
    }
  }
  function find(id: string) {
    const session = sessions.get(id)
    if (!session || session.deadline <= Date.now()) {
      void end(id)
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
    } catch (error) {
      reports?.report('session.refresh', error)
      await end(id)
    } finally {
      session.refreshing = undefined
    }
  }
  async function active(id: string, force = false) {
    const session = find(id)
    if (!session) return
    if (force || session.identity.expires <= Date.now() + 30000) {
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
        await end(id)
        res.setHeader('Set-Cookie', [setCookie(sessionKey, '', 0), setCookie(loginKey, '', 0)])
        return redirect(res, session ? accounts.logout(session.identity) : '/')
      }
      if (!['/token', '/system/open', '/system/save', '/pilot'].includes(pathname))
        return res.writeHead(404).end()
      const login = find(id)
      if (!login) return res.writeHead(401).end()
      if (req.headers['x-apogee-view'] !== login.viewId) return res.writeHead(403).end()
      const session = await active(id, req.headers['x-apogee-refresh'] === 'true')
      if (!session) return res.writeHead(401).end()
      if (pathname === '/system/open') {
        const transfer = req.headers['x-apogee-transfer']
        const play = await startPlay(
          convexUrl,
          session.identity,
          searchParams.get('id') ?? '',
          typeof transfer === 'string' ? transfer : undefined,
        )
        if (!play) return res.writeHead(409).end()
        res.writeHead(200, { 'Content-Type': 'application/json' })
        if ('transfer' in play) return res.end(JSON.stringify(play))
        session.play = play
        return res.end(JSON.stringify({ system: play.system, run: play.run }))
      }
      if (pathname === '/system/save' || pathname === '/pilot') {
        const play = session.play
        if (!play || req.headers['x-apogee-run'] !== play.run) return res.writeHead(409).end()
        if (pathname === '/pilot') {
          const size = Number(req.headers['content-length'])
          if (!(size > 0 && size <= 512)) return res.writeHead(400).end()
          const fields = new URLSearchParams(await text(req))
          return res.writeHead((await play.updatePilot(session.identity, fields)) ? 204 : 400).end()
        }
        const time = await play.save(session.identity, searchParams)
        if (time === null) return res.writeHead(409).end()
        res.writeHead(200, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify(time))
      }
      res.writeHead(200, { 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' })
      return res.end(session.identity.token)
    } else if (req.method !== 'GET') return res.writeHead(405).end()
    if (pathname === '/login') {
      const {
        url: location,
        state,
        codeVerifier,
      } = await accounts.begin(searchParams.get('invitation_token') || undefined)
      res.setHeader('Set-Cookie', setCookie(loginKey, state + '.' + codeVerifier, 300))
      return redirect(res, location)
    }
    if (pathname === '/callback') {
      const [state, verifier] = cookie(req, loginKey).split('.')
      const code = searchParams.get('code')
      res.setHeader('Set-Cookie', setCookie(loginKey, '', 0))
      if (!state || state !== searchParams.get('state') || !verifier || !code)
        return failure(res, 400, 'Sign-in expired. Please try again.')
      const identity = await accounts.finish(code, verifier)
      if (!identity || !(await accounts.signIn(identity)))
        return failure(res, 403, 'This account has not been admitted to Apogee.')
      await end(id, identity)
      const key = randomBytes(32).toString('hex')
      sessions.set(key, {
        identity,
        viewId: randomBytes(16).toString('hex'),
        close: new AbortController(),
        deadline: Date.now() + lifetime * 1000,
      })
      res.setHeader('Set-Cookie', [setCookie(loginKey, '', 0), setCookie(sessionKey, key, lifetime)])
      return redirect(res, '/systems')
    }
    if (pathname.startsWith('/_app/immutable/'))
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')
    if (pathname.startsWith('/_app/')) return (web ??= sirv('dist/web'))(req, res)
    const session = await active(id)
    if (pathname === '/session') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(
        JSON.stringify(session ? { view: session.viewId, url: convexUrl, reports: reports?.page } : null),
      )
    }
    if (pathname === '/' && session) return redirect(res, '/systems')
    if (pathname !== '/' && pathname !== '/mark.svg' && !session)
      return failure(res, 401, 'Sign in to Apogee at /')
    if (pathname === '/account') return redirect(res, '/systems')
    if (['/', '/systems', '/admin'].includes(pathname)) {
      req.url = pathname === '/' ? '/index.html' : '/systems.html'
      return (web ??= sirv('dist/web'))(req, res)
    }
    if (pathname === '/play' || pathname === '/visit') req.url = '/index.html'
    // Cache only static game files across the picker → Play navigation.
    if (pathname.startsWith('/assets/'))
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')
    else if (/^\/[\w-]+\.(png|svg)$/.test(pathname)) res.setHeader('Cache-Control', 'private, max-age=3600')
    game ??= sirv('dist')
    game(req, res)
  }
  const server = createServer((req, res) => {
    const operation = route(req)
    void handle(req, res).catch((error: unknown) => {
      reports?.report(operation, error)
      if (!res.headersSent) failure(res, 503, 'Account service unavailable. Please try again.')
      else res.destroy()
    })
  })
  const secret = process.env.APOGEE_ROOM_KEY
  if (secret)
    hostFlights(server, convexUrl, secret, (req) => {
      const login = find(cookie(req, sessionKey))
      if (req.headers.origin === origin && login && login.identity.expires > Date.now()) return login
    })
  else
    server.on('upgrade', (req, socket) => {
      if (req.url?.startsWith('/host-flight?')) socket.destroy()
    })
  serveFleet(
    server,
    (req) => {
      const session = find(cookie(req, sessionKey))
      if (req.headers.origin === origin && session && session.identity.expires > Date.now())
        return session.close.signal
    },
    (error) => reports?.report('fleet.socket', error),
  )
  server.once('close', () => clearInterval(sweep))
  return server
}
