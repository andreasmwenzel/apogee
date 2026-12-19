import { WorkOS } from '@workos-inc/node'
import { current, signIn, signOut } from '../src/hosted/api.ts'
import { connection, named } from './convex.ts'

export type Identity = {
  subject: string
  sessionId: string
  expires: number
  token: string
  refreshToken: string
}

export interface Accounts {
  begin(invitationToken?: string): Promise<{ url: string; state: string; codeVerifier: string }>
  finish(code: string, verifier: string): Promise<Identity | null>
  refresh(identity: Identity): Promise<Identity | null>
  signIn(identity: Identity): Promise<boolean>
  current(identity: Identity): Promise<boolean>
  revoke(identity: Identity): Promise<void>
  logout(identity: Identity): string
}

export function accounts(origin: string, clientId: string, convexUrl: string): Accounts {
  // The WorkOS API key stays in Convex. The server uses the authorization code
  // with a per-login PKCE verifier and keeps refresh tokens out of the browser.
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
  const db = (identity: Identity) => connection(convexUrl, identity)
  return {
    begin: (invitationToken) =>
      auth.getAuthorizationUrlWithPKCE({
        provider: 'authkit',
        redirectUri: origin + '/callback',
        invitationToken,
      }),
    finish: async (code, codeVerifier) => verify(await auth.authenticateWithCode({ code, codeVerifier })),
    refresh: async ({ refreshToken }) => verify(await auth.authenticateWithRefreshToken({ refreshToken })),
    signIn: async (identity) => !!(await named(signIn, db(identity).action(signIn, {}))),
    current: async (identity) => !!(await named(current, db(identity).query(current, {}))),
    revoke: async (identity) => {
      await named(signOut, db(identity).mutation(signOut, {}))
    },
    logout: ({ sessionId }) => auth.getLogoutUrl({ sessionId, returnTo: origin }),
  }
}
