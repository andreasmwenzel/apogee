import type { Segment } from '../flight/history.ts'
import { localKey } from './storage.ts'

// A local diagnostic ring, separate from fleet saves and never uploaded.
// One transaction appends and trims, including when two tabs are open.
const capacity = 32
export function flightArchive(system: { id: string } | undefined, unavailable: () => void) {
  let opened: Promise<IDBDatabase> | undefined
  let failed = false
  function database() {
    return (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(localKey('apogee-replays-v1', system), 1)
      request.onupgradeneeded = () => request.result.createObjectStore('segments', { autoIncrement: true })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }))
  }
  function failure() {
    if (!failed) unavailable()
    failed = true
  }
  async function append(vessel: string, segment: Segment) {
    try {
      const db = await database()
      const tx = db.transaction('segments', 'readwrite')
      tx.onabort = failure
      const store = tx.objectStore('segments')
      const add = store.add({ vessel, ...segment })
      add.onsuccess = () => {
        const last = Number(add.result) - capacity
        if (last > 0) store.delete(IDBKeyRange.upperBound(last))
      }
    } catch {
      failure()
    }
  }
  async function download() {
    try {
      const db = await database()
      const read = db.transaction('segments').objectStore('segments').getAll()
      read.onerror = failure
      read.onsuccess = () => {
        const link = document.createElement('a')
        link.download = 'Apogee-flight-segments.json'
        link.href = URL.createObjectURL(new Blob([JSON.stringify(read.result)], { type: 'application/json' }))
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      }
    } catch {
      failure()
    }
  }
  return { append, download }
}
