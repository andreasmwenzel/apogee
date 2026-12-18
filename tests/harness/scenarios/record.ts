// Standalone loopback playtest only. The browser uses its own disposable profile.
import { parseArgs } from 'node:util'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { launchChrome, collectErrors } from '../../browser-helpers.ts'
import { experiment } from './catalog.ts'
import { isUpdate } from '../../../src/cooperative/protocol.ts'

const {
  positionals: [id],
  values,
} = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4799' },
    out: { type: 'string', default: 'test-results/scenarios' },
    seconds: { type: 'string', default: '8' },
    follow: { type: 'string' },
    trigger: { type: 'string' },
    canvas: { type: 'boolean' },
  },
})
const { id: route } = experiment(id)
const seconds = Number(values.seconds),
  at = Number(values.trigger)
if (!Number.isFinite(seconds) || seconds <= 0 || (values.trigger !== undefined && !(at >= 0 && at < seconds)))
  throw Error('Expected an action within the recording')
const dir = join(values.out, route)
mkdirSync(dir, { recursive: true })
const browser = await launchChrome(values.canvas ? 'canvas' : 'webgl')
try {
  const size = { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport: size, recordVideo: { dir, size } })
  const errors = collectErrors(page, 'page')
  let tick = 0
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const packet: unknown = JSON.parse(payload.toString())
      if (isUpdate(packet)) tick = packet.tick
    }),
  )
  await page.goto('http://127.0.0.1:' + Number(values.port) + '/' + route)
  const button = (id: string) => page.locator('[data-do="' + id + '"]:visible').first()
  await button('camera-own').waitFor()
  if (values.follow) await button('camera-crew-' + Number(values.follow)).click()
  const start = tick
  async function until(elapsed: number) {
    const deadline = Date.now() + elapsed * 2000 + 10000
    while (tick < start + elapsed * 60) {
      if (Date.now() > deadline) throw Error('No progress at tick ' + tick)
      await page.waitForTimeout(25)
    }
  }
  if (values.trigger !== undefined) {
    await until(at)
    await button('triggerScenario').click()
  }
  await until(seconds)
  await page.screenshot({ path: join(dir, 'flight.png') })
  await page.close()
  await page.video()?.saveAs(join(dir, 'flight.webm'))
  await page.video()?.delete()
  assert.deepEqual(errors, [])
  console.log({ route, start, tick, dir })
} finally {
  await browser.close()
}
