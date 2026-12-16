import { makeFunctionReference } from 'convex/server'

export type Catalog = {
  pilot: string
  systems: { id: string; name: string; mode: 'career' | 'sandbox'; systemTime: number; selected: boolean }[]
}
export type Create = { name: string; mode: 'career' | 'sandbox' }
export type Select = { id: string }

export const list = makeFunctionReference<'query', Record<string, never>, Catalog | null>('systems:list')
export const create = makeFunctionReference<'mutation', Create, boolean>('systems:create')
export const select = makeFunctionReference<'mutation', Select, boolean>('systems:select')
