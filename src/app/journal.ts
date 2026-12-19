import { parseSave, type Save } from '../fleet/snapshot.ts'
import type { cloud } from '../hosted/cloud.ts'
import { record, list, integer } from '../validation.ts'

type Remote = ReturnType<typeof cloud>
interface Index {
  head?: string
  previous?: string
  revision: number
  queue: string[]
  pins: string[]
  writer: string
}
function open(name: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('apogee-snapshots-' + name, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('saves')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
function get(db: IDBDatabase, key: string) {
  return new Promise<unknown>((resolve, reject) => {
    const request: IDBRequest<unknown> = db.transaction('saves').objectStore('saves').get(key)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}
function decode(value: unknown): Index {
  if (value === undefined) return { revision: 0, queue: [], pins: [], writer: '' }
  if (
    !record(value) ||
    !integer(value.revision) ||
    typeof value.writer !== 'string' ||
    !list(value.queue) ||
    !value.queue.every((x) => typeof x === 'string') ||
    !list(value.pins) ||
    !value.pins.every((x) => typeof x === 'string')
  )
    throw Error('Unreadable save index')
  return {
    writer: value.writer,
    revision: value.revision,
    queue: value.queue,
    pins: value.pins,
    head: typeof value.head === 'string' ? value.head : undefined,
    previous: typeof value.previous === 'string' ? value.previous : undefined,
  }
}
export function exportSave(json: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  a.download = 'Apogee-system.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export async function journal(
  system: string,
  mode: string,
  remote: Remote | undefined,
  notify: (message: string) => void,
) {
  const db = await open(remote?.namespace ?? system)
  const writer = crypto.randomUUID()
  let index = decode(await get(db, 'index'))
  const decodeSave = (json: string) =>
    parseSave(json, system, remote ? mode : undefined, remote?.developerMode)
  async function read(id: string) {
    const json = await get(db, id)
    if (typeof json === 'string') {
      try {
        const data = decodeSave(json)
        if (data.operation === id) return data
      } catch {
        /* A damaged cache entry may still have a verified remote copy. */
      }
    }
    const confirmed = await remote?.read(id)
    if (!confirmed) throw Error('Missing snapshot')
    const data = decodeSave(confirmed.json)
    if (data.operation !== id) throw Error('Mismatched snapshot')
    return data
  }
  function update(change: (next: Index, store: IDBObjectStore) => void) {
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('saves', 'readwrite')
      const store = tx.objectStore('saves')
      const query: IDBRequest<unknown> = store.get('index')
      let next: Index
      query.onsuccess = () => {
        try {
          next = decode(query.result)
          if (next.writer !== index.writer || next.head !== index.head) {
            tx.abort()
            return
          }
          next.writer = writer
          change(next, store)
          store.put(next, 'index')
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
      tx.oncomplete = () => {
        index = next
        resolve()
      }
      tx.onabort = () => reject(tx.error ?? Error('Another tab took control'))
    })
  }

  async function recover(broken: string) {
    // Never overwrite a damaged revision. Recovery is itself a new publication.
    const earlier = remote && remote.revision > 1 ? await remote.read(undefined, remote.revision - 1) : null
    const prior = earlier
      ? decodeSave(earlier.json)
      : !remote && index.previous
        ? await read(index.previous)
        : undefined
    if (
      !prior ||
      !confirm(
        'The latest system save is unreadable. Recover the previous save at system time ' +
          prior.world.fleet.clock.toFixed(1) +
          ' s? The original will be kept.',
      )
    )
      throw Error('Recovery unavailable')
    const data = { ...prior, operation: crypto.randomUUID(), restoredFrom: prior.operation }
    await update((next, store) => {
      next.pins.push(broken, prior.operation, data.operation)
      store.put(JSON.stringify(prior), prior.operation)
      store.add(JSON.stringify(data), data.operation)
      next.head = data.operation
      next.previous = prior.operation
      next.revision = remote?.revision ?? 0
      next.queue = remote ? [data.operation] : []
    })
    return data
  }
  // A previous commit can have succeeded just before the browser disappeared.
  if (remote && remote.revision !== index.revision) {
    const acknowledged = remote.head ? index.queue.indexOf(remote.head) : -1
    if (acknowledged >= 0 && remote.revision === index.revision + acknowledged + 1) {
      await update((next) => {
        next.queue.splice(0, acknowledged + 1)
        next.revision = remote.revision
      })
    } else {
      if (index.queue.length && index.head) {
        const local = await read(index.head)
        if (
          !confirm(
            'Another device saved this system. Export this device’s unsynced copy and open the confirmed save? Cancel to leave both copies untouched.',
          )
        )
          throw Error('Conflicting saves')
        exportSave(JSON.stringify(local))
      }
      if (!remote.head) throw Error('Missing remote head')
      const head = remote.head
      const confirmed = await read(head).catch(() => recover(head))
      if (confirmed.operation === head)
        await update((next, store) => {
          if (next.head && next.queue.length) next.pins.push(next.head)
          store.put(JSON.stringify(confirmed), confirmed.operation)
          next.previous = next.head
          next.head = confirmed.operation
          next.revision = remote.revision
          next.queue = []
        })
    }
  }
  const head = index.head
  const initial = head ? await read(head).catch(() => recover(head)) : undefined
  await update(() => {})
  let active: Promise<boolean> | undefined
  let retry = 1000
  let failed = false
  let pending: string | undefined
  let timer: number | undefined
  async function drain() {
    if (!remote) return true
    try {
      while (index.queue.length) {
        const id = (pending = index.queue[0])
        const json = await get(db, id)
        if (typeof json !== 'string') throw Error('Missing queued save')
        const revision = await remote.send(id, json, index.revision)
        if (revision !== index.revision + 1) {
          notify('Save conflict · Local copy kept · Reopen the system')
          return false
        }
        await update((next) => {
          if (next.queue[0] !== id) throw Error('Unexpected save order')
          next.queue.shift()
          next.revision = revision
        })
        pending = undefined
      }
      if (failed) notify('System synced')
      failed = false
      retry = 1000
      return true
    } catch {
      if (!failed) notify('Saved on this device · Retrying sync')
      failed = true
      clearTimeout(timer)
      timer = window.setTimeout(() => void flush(), retry * (1 + Math.random() / 4))
      retry = Math.min(60000, retry * 2)
      return false
    }
  }
  function flush(): Promise<boolean> {
    return (active ??= drain().finally(() => {
      active = undefined
    }))
  }
  // Commit a launch and its pad (or a rewind and its outgoing branch)
  // together. A quota error on either write leaves the old head and queue intact.
  async function append(save: Save, pin = false, previous?: Save) {
    const batch = (previous ? [previous, save] : [save]).map((data) => {
      const json = JSON.stringify(data)
      decodeSave(json)
      return { id: data.operation, json }
    })
    return update((next, store) => {
      for (const { id, json } of batch) {
        const old = next.previous
        if (pin) next.pins.push(id)
        if (remote) {
          const last = next.queue.at(-1)
          if (last && last !== pending && !next.pins.includes(last)) next.queue.pop()
          next.queue.push(id)
        }
        if (old && !next.pins.includes(old) && !next.queue.includes(old)) store.delete(old)
        next.previous = next.head
        next.head = id
        store.add(json, id)
      }
    })
  }
  return {
    initial,
    close: () => {
      clearTimeout(timer)
      db.close()
    },
    append,
    read,
    flush,
    get status() {
      return remote
        ? index.queue.length
          ? 'Saved locally · Sync pending'
          : 'Synced · Revision ' + index.revision
        : 'Saved on this device'
    },
  }
}
