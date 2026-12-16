import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { page } from 'vitest/browser'
import { mount, tick, unmount } from 'svelte'
import Picker from '../src/systems/Picker.svelte'
import type { Catalog } from '../server/systems.ts'

const first = { id: 'one', name: 'Ares', selected: true, mode: 'career', systemTime: 1 } as const
const second = { id: 'two', name: 'Selene', selected: false, mode: 'sandbox', systemTime: 2 } as const
const close = vi.fn()
const feeds: EventTarget[] = []
let picker: ReturnType<typeof mount>

beforeEach(() => {
  feeds.length = 0
  close.mockClear()
  vi.stubGlobal(
    'EventSource',
    class extends EventTarget {
      constructor() {
        super()
        feeds.push(this)
        this.addEventListener('message', (event) => this.onmessage?.(event))
        this.addEventListener('error', () => this.onerror?.())
      }
      onmessage?: (event: Event) => void
      onerror?: () => void
      readyState = 1
      static CLOSED = 2
      close = close
    },
  )
  picker = mount(Picker, { target: document.body })
})
afterEach(async () => {
  await unmount(picker)
  expect(close).toHaveBeenCalled()
  vi.unstubAllGlobals()
})
async function show(systems: Catalog['systems'], lastEventId = 'session') {
  await tick()
  feeds[0].dispatchEvent(
    new MessageEvent('message', { lastEventId, data: JSON.stringify({ pilot: 'Jo', systems }) }),
  )
  await tick()
}

test('create trims the name, preserves a failed draft and sends the selected mode on retry', async () => {
  const post = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', post)
  await show([])
  const create = page.getByRole('button', { name: 'Create solar system' })
  const field = page.getByLabelText('Solar system name')
  await expect.element(create).toBeDisabled()
  await field.fill('  Ares ')
  await page.getByLabelText('Sandbox').click()
  await create.click()
  await expect.element(page.getByRole('alert')).toBeVisible()
  await expect.element(field).toHaveValue('  Ares ')
  await create.click()
  expect(post).toHaveBeenLastCalledWith('/systems', {
    method: 'POST',
    body: new URLSearchParams({ view: 'session', name: 'Ares', mode: 'sandbox' }),
  })
  await show([first])
  await expect.element(page.getByRole('heading', { name: 'Ares' })).toBeVisible()
  await page.getByRole('button', { name: /New solar system/ }).click()
  await expect.element(field).toHaveFocus()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect.element(field).not.toBeInTheDocument()
})

test('a reconnect clears private details and a replaced session cannot repopulate them', async () => {
  await show([first])
  feeds[0].dispatchEvent(new Event('error'))
  await expect.element(page.getByRole('status')).toHaveTextContent('Reconnecting…')
  await expect.element(page.getByText('Ares')).not.toBeInTheDocument()
  await show([first])
  await show([second], 'another-session')
  await expect.element(page.getByRole('status')).toHaveTextContent('Session ended')
  expect(document.body.textContent).not.toMatch(/Ares|Selene|Jo/)
})

test('selecting with an expired session drops the private list', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
  await show([first, second])
  await page.getByRole('button', { name: /Selene/ }).click()
  await expect.element(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  expect(document.body.textContent).not.toMatch(/Ares|Selene|Jo/)
})
