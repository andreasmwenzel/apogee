import { record } from '../src/validation'

// Only return the fields needed for admission. Invitation responses include a
// secret sign-up URL and token that must never reach Convex records or clients.
async function request(key: string, path: string, body?: object): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('https://api.workos.com/user_management/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    if (!response.ok) throw Error('WorkOS request failed')
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function verifiedUser(key: string, id: string) {
  const user = await request(key, 'users/' + encodeURIComponent(id))
  if (!record(user) || user.id !== id || user.email_verified !== true) return null
  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : undefined
  return { workosId: id, verified: true, email }
}

export async function acceptedBy(key: string, invitationId: string, email: string, account: string) {
  const invite = await request(key, 'invitations/' + encodeURIComponent(invitationId))
  return (
    record(invite) &&
    invite.id === invitationId &&
    invite.state === 'accepted' &&
    invite.accepted_user_id === account &&
    invite.email === email
  )
}

export async function sendInvitation(key: string, email: string) {
  const invite = await request(key, 'invitations', { email, expires_in_days: 7 })
  if (
    !record(invite) ||
    typeof invite.id !== 'string' ||
    invite.state !== 'pending' ||
    invite.email !== email ||
    typeof invite.expires_at !== 'string'
  )
    return
  const expires = Date.parse(invite.expires_at)
  if (expires > Date.now()) return { workosId: invite.id, expires }
}
