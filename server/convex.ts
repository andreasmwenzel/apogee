import { ConvexHttpClient } from 'convex/browser'
import { getFunctionName } from 'convex/server'
import type { Identity } from './identity.ts'

// Keep the function name with the failure. Its arguments stay out.
export class ConvexFailure extends Error {
  readonly operation: string
  constructor(operation: string, cause: unknown) {
    super('Convex call failed', { cause })
    this.operation = operation
  }
}

export function connection(url: string, identity: Identity) {
  const client = new ConvexHttpClient(url)
  client.setAuth(identity.token)
  return client
}

export async function named<T>(fn: Parameters<typeof getFunctionName>[0], call: Promise<T>) {
  try {
    return await call
  } catch (error) {
    throw new ConvexFailure(getFunctionName(fn), error)
  }
}
