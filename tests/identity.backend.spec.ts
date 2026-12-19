import { expect, test, vi } from 'vitest'
import { accounts } from '../server/identity.ts'

const auth = vi.hoisted(() => ({
  getAuthorizationUrlWithPKCE: vi.fn(),
  authenticateWithCode: vi.fn(),
  authenticateWithRefreshToken: vi.fn(),
  verifyAccessToken: vi.fn(),
}))

vi.mock('@workos-inc/node', () => ({
  WorkOS: class {
    userManagement = auth
  },
}))

test('both the callback and refresh require a matching, verified WorkOS identity', async () => {
  const provider = accounts('http://localhost:3000', 'client_test', 'https://example.convex.cloud')
  const response = {
    user: { id: 'user_jo', emailVerified: true },
    accessToken: 'access',
    refreshToken: 'refresh',
  }
  const claims = { sub: 'user_jo', client_id: 'client_test', sid: 'session', exp: 2000000 }
  auth.authenticateWithCode.mockResolvedValue(response)
  auth.verifyAccessToken.mockResolvedValue(claims)
  const signIn = () => provider.finish('code', 'verifier')
  const identity = await signIn()
  if (!identity) throw Error('Expected a signed-in pilot')
  expect(identity.expires).toBe(claims.exp * 1000)
  expect(auth.authenticateWithCode).toHaveBeenCalledWith({ code: 'code', codeVerifier: 'verifier' })
  auth.authenticateWithCode.mockResolvedValueOnce({
    ...response,
    user: { ...response.user, emailVerified: false },
  })
  expect(await signIn()).toBeNull()
  auth.authenticateWithCode.mockResolvedValueOnce({ ...response, impersonator: {} })
  expect(await signIn()).toBeNull()

  auth.authenticateWithRefreshToken.mockResolvedValue({ ...response, accessToken: 'rotated' })
  for (const invalid of [
    null,
    { ...claims, sub: 'user_kit' },
    { ...claims, client_id: 'other' },
    { ...claims, sid: '' },
  ]) {
    auth.verifyAccessToken.mockResolvedValueOnce(invalid)
    expect(await provider.refresh(identity)).toBeNull()
  }
  expect(await provider.refresh(identity)).toEqual({ ...identity, token: 'rotated' })
})

test('the invitation token travels to hosted AuthKit with the normal PKCE challenge', async () => {
  const provider = accounts('http://localhost:3000', 'client_test', 'https://example.convex.cloud')
  await provider.begin('invite')
  expect(auth.getAuthorizationUrlWithPKCE).toHaveBeenCalledWith({
    provider: 'authkit',
    invitationToken: 'invite',
    redirectUri: 'http://localhost:3000/callback',
  })
})
