import {
  makeFunctionReference,
  type ApiFromModules,
  type FunctionArgs,
  type FunctionReturnType,
} from 'convex/server'
import type * as admin from '../../convex/admin.ts'
import type * as players from '../../convex/players.ts'
import type * as systems from '../../convex/systems.ts'

// Both clients use the same public references. Type-only imports keep the
// handlers out of the browser and let clean builds run without a deployment.
import type * as snapshots from '../../convex/snapshots.ts'
import type * as friends from '../../convex/friends.ts'
import type * as visits from '../../convex/visits.ts'
import type * as chatApi from '../../convex/chat.ts'
type Api = ApiFromModules<{
  admin: typeof admin
  chat: typeof chatApi
  friends: typeof friends
  visits: typeof visits
  snapshots: typeof snapshots
  players: typeof players
  systems: typeof systems
}>
export const users: Api['admin']['users'] = makeFunctionReference('admin:users')
export type UserDirectory = NonNullable<FunctionReturnType<typeof users>>
export const invite: Api['admin']['invite'] = makeFunctionReference('admin:invite')
export const current: Api['players']['current'] = makeFunctionReference('players:current')
export const rename: Api['players']['rename'] = makeFunctionReference('players:rename')
export const signIn: Api['players']['signIn'] = makeFunctionReference('players:signIn')
export const signOut: Api['players']['signOut'] = makeFunctionReference('players:signOut')
export const list: Api['systems']['list'] = makeFunctionReference('systems:list')
export const create: Api['systems']['create'] = makeFunctionReference('systems:create')
export const select: Api['systems']['select'] = makeFunctionReference('systems:select')
export const setTheme: Api['players']['setTheme'] = makeFunctionReference('players:setTheme')
export type Catalog = NonNullable<FunctionReturnType<typeof list>>
export type Create = FunctionArgs<typeof create>
export const openSystem: Api['systems']['open'] = makeFunctionReference('systems:open')
export const checkpoint: Api['systems']['checkpoint'] = makeFunctionReference('systems:checkpoint')
export type SystemColor = Create['primaryColor']
type Opened = Extract<FunctionReturnType<typeof openSystem>, { id: string }>
export type SolarSystem = Omit<Opened, 'id' | 'transfer' | 'revision' | 'head' | 'playerId'> & { id: string }
export type PilotChange = FunctionArgs<typeof rename> | FunctionArgs<typeof setTheme>

export const beginUpload: Api['snapshots']['begin'] = makeFunctionReference('snapshots:begin')
export const commitUpload: Api['snapshots']['commit'] = makeFunctionReference('snapshots:commit')
export const readSnapshot: Api['snapshots']['read'] = makeFunctionReference('snapshots:read')
export const allowRequests: Api['visits']['allow'] = makeFunctionReference('visits:allow')
export const inbox: Api['visits']['inbox'] = makeFunctionReference('visits:inbox')
export const answer: Api['visits']['answer'] = makeFunctionReference('visits:answer')
export const requestVisit: Api['visits']['request'] = makeFunctionReference('visits:request')
export const decision: Api['visits']['decision'] = makeFunctionReference('visits:decision')
export const resolveVisit: Api['visits']['resolve'] = makeFunctionReference('visits:resolve')

export const findFriend: Api['friends']['lookup'] = makeFunctionReference('friends:lookup')
export const friendList: Api['friends']['list'] = makeFunctionReference('friends:list')
export const manageFriend: Api['friends']['manage'] = makeFunctionReference('friends:manage')
export type Friends = NonNullable<FunctionReturnType<typeof friendList>>
export type FriendAction = FunctionArgs<typeof manageFriend>['action']

export const channels: Api['chat']['channels'] = makeFunctionReference('chat:channels')
export const history: Api['chat']['history'] = makeFunctionReference('chat:history')
export const send: Api['chat']['send'] = makeFunctionReference('chat:send')
export const mark: Api['chat']['mark'] = makeFunctionReference('chat:mark')
export const chat = { channels, history, mark, send }
export type ChatApi = typeof chat
export type Channel = FunctionReturnType<typeof channels>[number]
export type Message = NonNullable<FunctionReturnType<typeof history>>['messages'][number]
