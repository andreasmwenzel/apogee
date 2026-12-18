import assert from 'node:assert/strict'
import { launchChrome } from '../../browser-helpers.ts'
import { lab } from './server.ts'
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
    await page.goto(server.url)
    await page.locator('header b').waitFor()
  }
  const [host, guest] = pages
  await host.getByText('Launch all').click()
  await guest.getByText('Stage', { exact: true }).waitFor()
  assert.equal(await guest.getByText('Restart launch').count(), 0)
  await guest.locator('select').selectOption({ label: '150 ms' })
  await guest.getByText('Right', { exact: true }).click()
  await guest.waitForFunction(() =>
    document.querySelector('summary')?.textContent?.match(/acknowledgment [1-9]/),
  )
  assert.equal(server.room.pilots.get(2)?.steer, 1)
  assert.equal(server.room.pilots.get(1)?.steer, 0)
  await host.getByText('10×').click()
  await guest.getByText(/thrust/).waitFor()
  assert.equal(server.room.rate, 1)
  await host.getByText('Start formation').click()
  await host.getByText('In orbit', { exact: false }).first().waitFor()
  await host.getByText('10×').click()
  await guest.locator('header').getByText(/10×/).waitFor()
  await host.close()
  await guest.getByText('Restart launch').waitFor()
  assert.deepEqual(errors, [])
  console.log('Eight Chrome pilots, delayed steering, warp veto, formation and host transfer passed')
} finally {
  await browser.close()
  await server.close()
}
