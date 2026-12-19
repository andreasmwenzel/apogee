import { cronJobs, makeFunctionReference } from 'convex/server'

const crons = cronJobs()
crons.daily(
  'Remove expired friend and flight requests',
  { hourUTC: 4, minuteUTC: 0 },
  makeFunctionReference<'mutation'>('friends:cleanup'),
)
crons.hourly(
  'Remove expired chat messages',
  { minuteUTC: 15 },
  makeFunctionReference<'mutation'>('chat:cleanup'),
)
export default crons
