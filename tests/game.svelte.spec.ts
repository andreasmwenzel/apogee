import { expect, test } from 'vitest'
import { tick } from 'svelte'
import { page } from 'vitest/browser'
import { surface } from '../src/ui/surface.svelte.ts'
import Room from '../src/ui/dialogs/Room.svelte'
import Ascent from '../src/ascent/Panel.svelte'
import { instruments } from '../src/ascent/instruments.svelte.ts'
import { required } from '../src/required.ts'

test('a room status update preserves the focused draft until the dialog is dismissed', async () => {
  const modal = document.createElement('dialog')
  document.body.append(modal)
  const { dialog } = await import('../src/app/markup.ts')
  const room = dialog(Room, 'room')
  const props = { invite: 'https://example.org/play?room=jo', publicRoom: false, join: () => {} }
  try {
    room('Multiplayer', { ...props, label: 'Connecting' })
    const code = page.getByLabelText('Room code')
    await code.fill('lunar')
    const field = code.element()
    room('Multiplayer', { ...props, label: '2 online' })
    expect(code.element()).toBe(field)
    expect(document.activeElement).toBe(field)
    await expect.element(code).toHaveValue('lunar')
    await expect.element(page.getByText('2 online')).toBeVisible()
    modal.close()
    room('Multiplayer', { ...props, label: '3 online' })
    expect(field.isConnected).toBe(false)
    await expect.element(code).toHaveValue('')
    await expect.element(page.getByRole('heading', { name: 'Multiplayer' })).toBeVisible()
  } finally {
    modal.close()
    modal.remove()
  }
})

test('a new altitude only writes to the ascent altimeter', async () => {
  const panel = surface(Ascent)
  const display = instruments()
  display.alt = '2.4 km'
  display.speed = '100 m/s'
  const writes: MutationRecord[] = []
  const observer = new MutationObserver((records) => writes.push(...records))
  try {
    panel.paint(document.body, { display, name: 'Scout', goal: 'Orbit' })
    const data = required(document.querySelector('.a-data'))
    const alt = required(data.querySelector('.a-alt'))
    observer.observe(data, { childList: true, subtree: true, characterData: true, attributes: true })
    display.speed = '100 m/s'
    display.alt = '2.5 km'
    await tick()
    expect(alt.textContent).toBe('2.5 km')
    expect(data.querySelector('.a-speed')?.textContent).toBe('100 m/s')
    writes.push(...observer.takeRecords())
    expect(writes.length).toBeGreaterThan(0)
    expect(writes.every((record) => alt.contains(record.target))).toBe(true)
  } finally {
    observer.disconnect()
    panel.clear()
  }
})
