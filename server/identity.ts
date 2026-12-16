import { WorkOS } from '@workos-inc/node'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'

export type Player = { id: string; displayName: string; role: 'admin' | 'player' }
export type Identity = {
  subject: string
  sessionId: string
  expires: number
  token: string
  refreshToken: string
}

export interface Accounts {
  begin(): Promise<{ url: string; state: string; codeVerifier: string }>
  finish(code: string, verifier: string): Promise<Identity | null>
  refresh(identity: Identity): Promise<Identity | null>
  signIn(identity: Identity): Promise<Player | null>
  current(identity: Identity): Promise<Player | null>
  rename(identity: Identity, displayName: string): Promise<Player | null>
  logout(identity: Identity): string
}

export function accounts(origin: string, clientId: string, convexUrl: string): Accounts {
  // The WorkOS API key stays in Convex. The server uses the authorization code
  // with a per-login PKCE verifier and keeps both tokens out of the browser.
  const { userManagement: auth } = new WorkOS({
    clientId,
    issuer: ['https://api.workos.com/', 'https://api.workos.com/user_management/' + clientId],
  })
  async function verify(response: Awaited<ReturnType<typeof auth.authenticateWithCode>>) {
    const { accessToken, refreshToken, user, impersonator } = response
    if (!user.emailVerified || impersonator) return null
    const claims = await auth.verifyAccessToken(accessToken)
    if (!claims || claims.sub !== user.id || claims.client_id !== clientId || !claims.sid) return null
    return {
      subject: user.id,
      sessionId: claims.sid,
      expires: claims.exp * 1000,
      token: accessToken,
      refreshToken,
    }
  }
  function db(identity: Identity) {
    const connection = new ConvexHttpClient(convexUrl)
    connection.setAuth(identity.token)
    return connection
  }
  const signIn = makeFunctionReference<'action', Record<string, never>, Player | null>('players:signIn')
  const current = makeFunctionReference<'query', Record<string, never>, Player | null>('players:current')
  const rename = makeFunctionReference<'mutation', { displayName: string }, Player | null>('players:rename')
  return {
    begin: () => auth.getAuthorizationUrlWithPKCE({ provider: 'authkit', redirectUri: origin + '/callback' }),
    finish: async (code, codeVerifier) => verify(await auth.authenticateWithCode({ code, codeVerifier })),
    refresh: async ({ refreshToken }) => verify(await auth.authenticateWithRefreshToken({ refreshToken })),
    signIn: (identity) => db(identity).action(signIn, {}),
    current: (identity) => db(identity).query(current, {}),
    rename: (identity, displayName) => db(identity).mutation(rename, { displayName }),
    logout: ({ sessionId }) => auth.getLogoutUrl({ sessionId, returnTo: origin }),
  }
}
