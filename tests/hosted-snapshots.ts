import { launchChrome, collectErrors } from './browser-helpers.ts'
import { origin, server } from './hosted-fixture.ts'
import { verifyReplays } from './history.ts'
import { assemble } from './vehicle.ts'
import type { Page } from 'playwright'
import assert from 'node:assert/strict'

const browser = await launchChrome('canvas')
async function login(page: Page, code = 'owner') {
  page.setDefaultTimeout(12000)
  const start = await page.request.get(origin + '/login', { maxRedirects: 0 })
  await page.goto(origin + start.headers().location.replace('code=owner', 'code=' + code))
  await page.getByRole('button', { name: 'New solar system' }).waitFor()
}
const selected = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(name), pressed: true }).waitFor()
async function create(
  page: Page,
  name: string,
  style: 'Personal' | 'Shared' = 'Personal',
  developer = false,
) {
  await page.getByRole('button', { name: 'New solar system' }).click()
  const tools = page.getByRole('checkbox', { name: 'Developer mode' })
  assert.equal(await tools.count(), 0)
  await page.getByRole('radio', { name: 'Sandbox' }).check()
  assert.equal(await tools.isChecked(), false)
  if (developer) await tools.check()
  assert.ok(await page.getByRole('radio', { name: 'Personal' }).isChecked())
  if (style === 'Shared') await page.getByRole('radio', { name: 'Shared' }).check()
  await page.getByRole('radio', { name: 'Green' }).check()
  await page.getByLabel('Solar system name').fill(name)
  await page.getByRole('button', { name: 'Create solar system' }).click()
  await selected(page, name)
}
async function openChat(page: Page, kind: string) {
  await page.getByRole('button', { name: 'Chat', exact: true }).click()
  await page
    .locator('#chat')
    .getByRole('button', { name: new RegExp(kind) })
    .click()
  await page.locator('#chat').getByText('No messages yet.').waitFor()
}
async function exchange(sender: Page, recipient: Page, kind: string, body: string) {
  await openChat(sender, kind)
  const field = sender.locator('#chat textarea')
  await field.fill(body)
  await field.press('Enter')
  await recipient.locator('[aria-label="Chat"].unread').waitFor()
  await recipient.getByRole('button', { name: 'Chat', exact: true }).click()
  await recipient
    .locator('#chat')
    .getByRole('button', { name: new RegExp(kind) })
    .click()
  await recipient.getByRole('log').getByText(body, { exact: true }).waitFor()
  await recipient.locator('#chat textarea').pressSequentially('m x hello')
  await recipient.locator('#chat textarea').press('Shift+Enter')
  await recipient.locator('#chat textarea').press('Enter')
  await sender.getByRole('log').getByText('m x hello', { exact: true }).waitFor()
  if (kind === 'Direct message') {
    const log = recipient.getByRole('log')
    await field.fill('Mission log\n'.repeat(20))
    await field.press('Enter')
    await recipient.waitForFunction(() => {
      const el = document.querySelector('#chat [role="log"]')
      return el && el.scrollTop > 0 && el.scrollHeight - el.scrollTop <= el.clientHeight + 1
    })
    await log.evaluate((el) => (el.scrollTop = 0))
    const latest = recipient.getByRole('button', { name: /Latest messages/ })
    await latest.waitFor()
    await field.fill('On the pad')
    await field.press('Enter')
    await log.getByText('On the pad').waitFor()
    assert.equal(await log.evaluate((el) => el.scrollTop), 0)
    await latest.click()
    await recipient.getByRole('button', { name: 'Mute chat' }).click()
    await recipient.getByRole('button', { name: 'Unmute chat' }).click()
    await recipient.getByRole('button', { name: 'Mute chat' }).waitFor()
  }
  for (const page of [sender, recipient]) await page.getByRole('button', { name: 'Close chat' }).click()
}
try {
  const laptop = await browser.newPage()
  const phone = await browser.newPage()
  const errors = [collectErrors(laptop, 'page'), collectErrors(phone, 'page')]
  await login(laptop)
  await login(phone)
  await laptop.getByRole('link', { name: 'Admin' }).click()
  await laptop.getByRole('heading', { name: 'Users' }).waitFor()
  assert.equal(new URL(laptop.url()).pathname, '/admin')
  assert.ok(await laptop.getByRole('button', { name: 'Send invitation' }).isDisabled())
  await laptop.getByRole('link', { name: 'Solar systems' }).click()
  await create(laptop, 'Horizon', 'Personal', true)
  const guest = await browser.newPage()
  await login(guest, 'guest')
  assert.equal(await guest.getByRole('link', { name: 'Admin' }).count(), 0)
  await guest.goto(origin + '/admin')
  await guest.getByText('Admin access required.').waitFor()
  assert.equal(await guest.locator('table').count(), 0)
  await guest.getByRole('link', { name: 'Solar systems' }).click()
  await guest.getByRole('button', { name: 'New solar system' }).click()
  await guest.getByRole('radio', { name: 'Sandbox' }).check()
  assert.equal(await guest.getByRole('checkbox', { name: 'Developer mode' }).count(), 0)
  await guest.getByRole('button', { name: 'Solar systems', exact: true }).click()
  for (const page of [laptop, guest]) {
    await page.getByRole('button', { name: 'Friends', exact: true }).click()
    await page.getByRole('button', { name: 'Add friend' }).click()
  }
  const code = await laptop.locator('#friends-menu code').innerText()
  await guest.getByLabel('Friend code', { exact: true }).fill(code)
  await guest.getByRole('button', { name: 'Send request' }).click()
  await laptop.getByRole('button', { name: 'Accept', exact: true }).click()
  await laptop.getByRole('button', { name: 'Friends', exact: true }).click()
  await exchange(laptop, guest, 'Direct message', '<b>Ready?</b>')
  await guest.getByRole('button', { name: 'Friends', exact: true }).click()
  await laptop.getByRole('link', { name: 'Play Horizon' }).click()
  const room = laptop.locator('header [data-do=room]')
  const toggleTools = async () => {
    await laptop.keyboard.press('F3')
    await laptop.locator('.debugPanel summary').click()
  }
  const kick = laptop.getByRole('slider', { name: /Ejection/ })
  await room.waitFor()
  await toggleTools()
  await kick.fill('9')
  await laptop.keyboard.press('F3')
  await assemble(laptop)
  await laptop.locator('#hud [data-do=stage]').first().click()
  await laptop.locator('body.flying').waitFor()
  await toggleTools()
  assert.equal(await kick.inputValue(), '9')
  await verifyReplays(laptop)
  await laptop.keyboard.press('F3')
  const flightStart = await laptop.evaluate(() => performance.timeOrigin)
  await room.click()
  await laptop.getByLabel('Allow join requests').check()
  assert.equal(await laptop.getByLabel('Invite link', { exact: true }).count(), 0)
  await laptop.locator('header [data-do=program]').waitFor()
  await guest.getByRole('button', { name: / actions$/ }).click()
  const ask = guest.getByRole('button', { name: 'Ask to join', exact: true })
  await ask.waitFor()
  assert.ok(
    await ask.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    }),
  )
  const sendRequest = guest.getByRole('button', { name: 'Send request', exact: true })
  const request = async () => {
    await ask.click()
    await sendRequest.click()
    await guest.getByText(/Waiting ·/).waitFor()
    assert.equal(new URL(guest.url()).pathname, '/systems')
  }
  await request()
  await guest.getByRole('button', { name: 'Cancel request' }).click()
  await ask.waitFor()
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  await request()
  await laptop
    .locator('header')
    .getByText(/asks to join/)
    .waitFor()
  assert.equal(await laptop.locator('dialog[open]').count(), 0)
  await laptop.getByRole('button', { name: 'Decline', exact: true }).click()
  await guest.getByText(/take guests right now/).waitFor()
  await request()
  await laptop.locator('header').getByRole('button', { name: 'Details', exact: true }).click()
  // Exhaust the automatic retries, then retry manually. Send a real control
  // after replay has started, so a snapshot alone cannot pass the test.
  await laptop.evaluate(() => {
    let failures = 0
    window.WebSocket = class extends WebSocket {
      override send(data: Parameters<WebSocket['send']>[0]) {
        if (typeof data === 'string' && this.url.includes('prepare=') && data.includes('"proof"')) {
          if (failures < 4) {
            document.body.dataset.failedProof = String(++failures)
            return super.send(data.replace('"proof":"', '"proof":"wrong-'))
          }
          if (!document.body.dataset.sentPower) {
            document.body.dataset.sentPower = 'true'
            queueMicrotask(() => {
              const power = document.querySelector<HTMLInputElement>('#power')
              if (power) {
                power.value = '87'
                power.dispatchEvent(new Event('input', { bubbles: true }))
              }
            })
          }
        }
        super.send(data)
      }
    }
  })
  await laptop.getByRole('button', { name: 'Accept', exact: true }).click()
  await guest.getByRole('button', { name: 'Retry join request' }).waitFor({ timeout: 20000 })
  await laptop.locator('body.flying[data-failed-proof="4"]').waitFor()
  await laptop.locator('header [data-do=program]').waitFor()
  await room.click()
  await laptop.getByRole('button', { name: 'Retry', exact: true }).click()
  await laptop.locator('body[data-sent-power=true]').waitFor()
  await laptop.locator('header [data-do=program]').waitFor({ state: 'detached', timeout: 20000 })
  assert.equal(await laptop.evaluate(() => performance.timeOrigin), flightStart)
  await laptop.locator('body.flying').waitFor()
  await laptop.waitForFunction(() => document.querySelector<HTMLInputElement>('#power')?.value === '87')
  console.log('Browser and server matched a live ascent and retained a throttle change without reloading.')
  await room.click()
  await laptop.getByText('Server connected', { exact: true }).waitFor()
  await guest.getByText(/Ready to join/).waitFor()
  assert.equal(new URL(guest.url()).pathname, '/systems')
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  await guest.getByRole('button', { name: 'Join now' }).click()
  await guest.locator('header [data-do=room]').click()
  await guest.getByText('Server connected', { exact: true }).waitFor()
  await laptop.getByLabel('Allow join requests').uncheck()
  await laptop.getByRole('button', { name: 'Invite', exact: true }).waitFor({ state: 'detached' })
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  await guest.getByRole('button', { name: 'Close', exact: true }).click()
  await exchange(guest, laptop, 'System chat.*Horizon', 'Ready for launch?')
  await guest.keyboard.press('F3')
  assert.equal(await guest.locator('.debugPanel').count(), 0)
  await toggleTools()
  assert.equal(await kick.inputValue(), '9')
  await kick.fill('8')
  await laptop.locator('.debugPanel').getByText('8.00', { exact: true }).waitFor()
  await laptop.keyboard.press('F3')
  await laptop.locator('body.flying').waitFor()
  await guest.locator('header [data-do=room]').click()
  await laptop.goto(origin + '/systems')
  await guest.locator('dialog').getByText('All ships paused').waitFor()
  await laptop.addInitScript(() => {
    // Decline the first reverse trial. The server should keep the same
    // flight live until another trial succeeds.
    let declined = ''
    window.WebSocket = class extends WebSocket {
      override send(data: Parameters<WebSocket['send']>[0]) {
        if (typeof data === 'string' && data.includes('"checked"')) {
          const packet: unknown = JSON.parse(data)
          if (packet && typeof packet === 'object' && 'trial' in packet && typeof packet.trial === 'string') {
            declined ||= packet.trial
            if (declined === packet.trial) return
            document.body.dataset.retriedReturn = 'true'
          }
        }
        super.send(data)
      }
    }
  })
  await selected(laptop, 'Horizon')
  await laptop.getByRole('link', { name: 'Play Horizon' }).click()
  await laptop.locator('body.flying').waitFor()
  await guest.getByText('Server connected', { exact: true }).waitFor()
  await room.click()
  await laptop.getByText('Revert to launch', { exact: true }).click()
  await laptop.getByText('Revert all ships', { exact: true }).click()
  await laptop.locator('body.flying').waitFor({ state: 'detached' })
  const beforeReturn = await laptop.evaluate(() => performance.timeOrigin)
  await guest.getByRole('button', { name: 'Close', exact: true }).click()
  await assemble(guest)
  await guest.locator('#hud [data-do=stage]').first().click()
  await guest.locator('body.flying').waitFor()
  if (await laptop.locator('dialog[open]').count())
    await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  if (await laptop.locator('.emptyBay').count()) await assemble(laptop)
  await laptop.locator('#hud [data-do=stage]').first().click()
  await laptop.locator('body.flying').waitFor()
  await guest.close()
  await laptop.locator('header [data-do=program]').waitFor({ timeout: 20000 })
  await laptop.locator('body.flying[data-retried-return=true]').waitFor()
  await room.click()
  assert.equal(await laptop.getByLabel('Allow join requests').isChecked(), false)
  assert.equal(await laptop.evaluate(() => performance.timeOrigin), beforeReturn)
  await laptop.getByRole('button', { name: 'Close', exact: true }).click()
  await laptop.locator('header [data-do=tracking]').waitFor()
  console.log('Personal returned to the browser with requests disabled.')
  console.log('Authenticated room froze and restored all ships on host return.')
  await laptop.goto(origin + '/systems')
  await selected(laptop, 'Horizon')
  await create(laptop, 'Solstice', 'Shared', true)
  await laptop.getByRole('link', { name: 'Play Solstice' }).click()
  await room.click()
  await laptop.getByText('Server connected', { exact: true }).waitFor()
  await laptop.getByRole('button', { name: / actions$/ }).click()
  await laptop.getByRole('button', { name: 'Invite', exact: true }).click()
  const visitor = await browser.newPage()
  await login(visitor, 'guest')
  await visitor.getByRole('button', { name: 'Friends', exact: true }).click()
  await visitor.getByText(/Invited you/).waitFor()
  await visitor.getByRole('button', { name: / actions$/ }).click()
  await laptop.getByRole('button', { name: 'Cancel invite' }).click()
  await visitor.getByText(/Invited you/).waitFor({ state: 'detached' })
  await laptop.getByRole('button', { name: 'Invite', exact: true }).click()
  await visitor.getByRole('button', { name: 'Decline invite' }).click()
  await laptop.getByRole('button', { name: 'Invite', exact: true }).waitFor()
  await visitor.getByRole('button', { name: 'Join', exact: true }).click()
  await visitor.getByRole('button', { name: 'Join now' }).click()
  const crew = visitor.locator('header [data-do=room]')
  await crew.click()
  await visitor.getByText('Server connected', { exact: true }).waitFor()
  for (const page of [laptop, visitor]) await page.getByRole('button', { name: 'Close', exact: true }).click()
  await exchange(laptop, visitor, 'System chat.*Solstice', 'Starting warp')
  await toggleTools()
  assert.equal(await kick.inputValue(), '5')
  await kick.fill('12')
  await laptop.locator('.debugPanel').getByText('12.00', { exact: true }).waitFor()
  await laptop.keyboard.press('F3')
  await room.click()
  await crew.click()
  await laptop.getByRole('button', { name: /Pass time warp to/ }).click()
  await visitor.getByRole('button', { name: /Pass time warp to/ }).waitFor()
  await laptop.goto(origin + '/systems')
  await visitor.getByText(/Offline · Warp holder/).waitFor({ state: 'detached' })
  await visitor.getByRole('button', { name: 'Close', exact: true }).click()
  await assemble(visitor)
  await visitor.locator('#hud [data-do=stage]').first().click()
  await visitor.locator('body.flying').waitFor()
  await visitor.close()
  await selected(laptop, 'Solstice')
  console.log('Shared guest took warp and launched after the creator left.')
  await create(laptop, 'Gemini')
  await laptop.getByRole('link', { name: 'Play Gemini' }).click()
  await room.waitFor()
  await laptop.keyboard.press('F3')
  assert.equal(await laptop.locator('.debugPanel').count(), 0)
  await assemble(laptop)
  await laptop.locator('#hud [data-do=stage]').first().click()
  await laptop.locator('body.flying').waitFor()
  await laptop.locator('header [data-do=program]').click()
  await laptop.locator('[data-do=syncSystem]').click()
  await laptop.getByText('System saved', { exact: true }).waitFor({ state: 'attached' })
  await selected(phone, 'Gemini')
  await phone.getByRole('link', { name: 'Play Gemini' }).click()
  await phone.getByRole('button', { name: 'Transfer control', exact: true }).click()
  await phone.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  await phone.locator('[data-do=revert]').click()
  await phone.getByText('Revert to segment start', { exact: true }).waitFor()
  await phone.getByText('Revert to launch', { exact: true }).click()
  await phone.locator('body.flying').waitFor({ state: 'detached' })
  console.log('A second device resumed a paused Personal flight and restored its launch.')
  assert.deepEqual(errors, [[], []])
} finally {
  await browser.close()
  server.close()
}
