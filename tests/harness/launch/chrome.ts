import assert from 'node:assert/strict'
import { launchChrome } from '../../browser-helpers.ts'
import { lab } from './server.ts'
const cpu = Number(process.argv[2] ?? 1)
if (![1, 2, 4, 6].includes(cpu)) throw Error('Choose a CPU slowdown of 1, 2, 4 or 6')
const server = await lab()
const browser = await launchChrome('canvas')
try {
  const errors: string[] = []
  const pages = await Promise.all(Array.from({ length: 8 }, () => browser.newPage()))
  for (const page of pages) {
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await page.goto(server.url)
    await page.locator('header b').waitFor()
  }
  const [host, guest] = pages
  await host.locator('summary').click()
  await guest.locator('summary').click()
  await host.getByLabel('Atmospheric heating').check()
  await host.getByText('Launch all').click()
  await guest.getByText(/Atmospheric heating off/).waitFor()
  await host.getByText('Reset defaults').click()
  await host.getByText('Restart launch').click()
  await guest.getByText(/Full physics/).waitFor()
  await guest.getByText('Stage', { exact: true }).waitFor()
  assert.equal(await guest.getByText('Restart launch').count(), 0)
  await guest.locator('select').selectOption({ label: '150 ms' })
  await guest.getByText('Right', { exact: true }).click()
  await guest.waitForFunction(() =>
    document.querySelector('summary')?.textContent?.match(/acknowledgment [1-9]/),
  )
  console.log({ cpu, guest: await guest.locator('summary').textContent() })
  if (process.env.LAB_SCREENSHOT) await host.screenshot({ path: process.env.LAB_SCREENSHOT })
  assert.equal(server.room.members.get(2)?.session.state.steer, 1)
  assert.equal(server.room.members.get(1)?.session.state.steer, 0)
  await host.getByText('10×').click()
  await guest.getByText(/thrust/).waitFor()
  assert.equal(server.room.rate, 1)
  await host.getByText('Start formation').click()
  await host.getByText('In orbit', { exact: false }).first().waitFor()
  await host.getByText('10×').click()
  await guest.locator('header').getByText(/10×/).waitFor()
  await guest.getByText('Stage', { exact: true }).click()
  await host
    .locator('article')
    .nth(1)
    .getByText(/2 stages/)
    .waitFor()
  await host.close()
  await guest.getByText('Restart launch').waitFor()
  assert.deepEqual(errors, [])
  console.log('Eight Chrome pilots, delayed steering, warp veto, formation and host transfer passed')
} finally {
  await browser.close()
  await server.close()
}
