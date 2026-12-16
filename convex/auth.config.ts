import type { AuthConfig } from 'convex/server'

const clientId = process.env.WORKOS_CLIENT_ID
if (!clientId?.startsWith('client_')) throw new Error('Configure the WorkOS client ID for this deployment')
const jwks = `https://api.workos.com/sso/jwks/${clientId}`

// AuthKit supports both an audience-bound issuer and a client-specific issuer.
export default {
  providers: [
    {
      type: 'customJwt',
      issuer: 'https://api.workos.com/',
      algorithm: 'RS256',
      jwks,
      applicationID: clientId,
    },
    {
      type: 'customJwt',
      issuer: `https://api.workos.com/user_management/${clientId}`,
      algorithm: 'RS256',
      jwks,
    },
  ],
} satisfies AuthConfig
