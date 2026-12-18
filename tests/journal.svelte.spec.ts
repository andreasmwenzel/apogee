import { test, expect, vi } from 'vitest'
import { journal } from '../src/app/journal.ts'
import { model } from '../src/flight/history.ts'
import { laboratory } from '../src/progress/career.ts'
import type { Save } from '../src/fleet/snapshot.ts'

function setup() {
  const namespace = crypto.randomUUID()
  const remote = {
    namespace,
    head: undefined,
    revision: 0,
    read: async () => null,
    send: vi.fn(async (_id: string, _json: string, base: number) => base + 1),
  }
  const open = () => journal(namespace, 'career', remote, () => {})
  const save = (operation: string): Save => ({
    system: namespace,
    mode: 'career',
    model,
    operation,
    format: 1,
    workshop: '{"workshops":{},"blueprints":[]}',
    world: {
      fleet: { clock: 0, entries: [], serial: 0 },
      offset: 0,
      progress: { lab: laboratory(), best: 0, orbits: [], science: 0, medals: [] },
    },
  })
  return { namespace, remote, open, save }
}

test('an aborted boundary transaction preserves both the head and the pending queue', async () => {
  const { open, save, remote } = setup()
  const db = await open()
  await db.append(save('first'))
  await expect(db.append(save('first'), true, save('pad'))).rejects.toThrow()
  await expect(db.read('pad')).rejects.toThrow()
  const next = await open()
  expect(next.initial?.operation).toBe('first')
  await expect(db.append(save('stale'))).rejects.toThrow()
  expect(await next.flush()).toBe(true)
  expect(remote.send.mock.calls.map((call) => call[0])).toEqual(['first'])
})

test('reload retains ordered targets and coalesces only replaceable autosaves', async () => {
  const { open, save, remote } = setup()
  const db = await open()
  await db.append(save('start'), true, save('pad'))
  await db.append(save('early'))
  await db.append(save('latest'))
  const next = await open()
  expect(next.initial?.operation).toBe('latest')
  expect(await next.flush()).toBe(true)
  expect(remote.send.mock.calls.map(([id, , base]) => [id, base])).toEqual([
    ['pad', 0],
    ['start', 1],
    ['latest', 2],
  ])
  expect((await next.read('pad')).operation).toBe('pad')
})

test('a lost acknowledgement after a crash does not republish the committed operation', async () => {
  const { namespace, remote, open, save } = setup()
  const db = await open()
  await db.append(save('start'), true, save('pad'))
  const next = await journal(namespace, 'career', { ...remote, head: 'pad', revision: 1 }, () => {})
  expect(await next.flush()).toBe(true)
  expect(remote.send.mock.calls.map(([id, , base]) => [id, base])).toEqual([['start', 1]])
})

test('a quota error aborts the write and keeps the last complete system', async () => {
  const { open, save } = setup()
  const db = await open()
  await db.append(save('valid'))
  const add = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementationOnce(function (
    this: IDBObjectStore,
  ) {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  try {
    await expect(db.append(save('failure'))).rejects.toThrow()
  } finally {
    add.mockRestore()
  }
  expect((await open()).initial?.operation).toBe('valid')
})
