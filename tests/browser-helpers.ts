import type { Server } from 'node:http'
import type { CDPSession, Locator } from 'playwright'
import { required } from '../src/required.ts'

export function localServerURL(server: Server) {
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Expected a listening TCP server')
  return 'http://127.0.0.1:' + address.port
}

export async function bounds(locator: Locator) {
  return required(await locator.boundingBox(), 'Missing bounds for ' + locator)
}

export function singleTouch(session: CDPSession) {
  return (...event: ['touchEnd'] | ['touchStart' | 'touchMove', number, number]) => {
    const [type, x, y] = event
    return session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })
  }
}
