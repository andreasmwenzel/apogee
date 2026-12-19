import type { Friends } from '../../hosted/api.ts'

export function friendNotices(roster: Friends | undefined, now: number) {
  const notices: { key: string; friend: string; text: string }[] = []
  for (const person of roster?.people ?? []) {
    const { id: friend, name } = person
    if (!person.accepted && !person.sent && person.expires > now)
      notices.push({ key: friend, friend, text: name + ' sent a friend request' })
    for (const system of person.systems) {
      if (!system.shared && (system.until ?? 0) <= now) continue
      const { request, invited } = system
      if (invited && invited > now)
        notices.push({ key: friend + invited, friend, text: name + ' invited you to ' + system.name })
      if (request && request.expires > now && (request.state === 'ready' || request.state === 'failed'))
        notices.push({
          key: request.ticket + request.state,
          friend,
          text:
            request.state === 'ready'
              ? name + ' accepted · Join ' + system.name
              : 'Could not join ' + system.name + ' · Retry',
        })
    }
  }
  return notices
}
