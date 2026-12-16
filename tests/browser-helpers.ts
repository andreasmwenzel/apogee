import type { Server } from 'node:net'
import { chromium, type CDPSession, type Locator, type Page } from 'playwright'
import { required } from '../src/required.ts'

export function localServerURL(server: Pick<Server, 'address'>) {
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

export function launchChrome(renderer: 'webgl' | 'canvas') {
  return chromium.launch({
    channel: 'chrome',
    args: [renderer === 'canvas' ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
  })
}

export function collectErrors(page: Page, include: 'page' | 'page-and-console') {
  const errors: string[] = []
  page.on('pageerror', (error) => {
    errors.push(error.message)
    console.error(error.message)
  })
  if (include === 'page-and-console') {
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
  }
  return errors
}
