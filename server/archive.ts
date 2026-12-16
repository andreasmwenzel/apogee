import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import * as v from 'valibot'
import { storedShip, type StoredShip, type World, type AtlasFlight } from '../src/worlds/types.ts'

function decode(raw: unknown) {
  const data: unknown = JSON.parse(String(raw))
  if (!v.is(storedShip, data) || !data.checkpoint.flight) throw Error('Invalid recorded ship')
  return data
}

// The database lives outside the directory served by Vite, including in development.
export const dataFile = (filename: string) => join(homedir(), '.local', 'share', 'apogee', filename)
export function archive(path = process.env.APOGEE_DB ?? dataFile('worlds.sqlite')) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  try {
    db.exec(`
    -- Only one simulation process may advance this archive at once.
    PRAGMA locking_mode = EXCLUSIVE;
    PRAGMA busy_timeout = 1000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS pilots(id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS worlds(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES pilots, name TEXT NOT NULL,
      time REAL NOT NULL, shared INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS members(
      world TEXT NOT NULL REFERENCES worlds, pilot TEXT NOT NULL REFERENCES pilots,
      launch INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(world,pilot)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS flights(
      id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds, data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS snapshots(
      id TEXT PRIMARY KEY, world TEXT NOT NULL REFERENCES worlds, name TEXT NOT NULL, time REAL NOT NULL,
      automatic INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS worlds_owner ON worlds(owner);
    CREATE INDEX IF NOT EXISTS flights_world ON flights(world);
    CREATE INDEX IF NOT EXISTS saves_world ON snapshots(world);
  `)
  } catch (error) {
    db.close()
    throw error
  }
  function atomic<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function worlds(pilot: string): World[] {
    return db
      .prepare(
        'SELECT * FROM worlds WHERE owner=? OR id IN (SELECT world FROM members WHERE pilot=?) ORDER BY rowid DESC',
      )
      .all(pilot, pilot)
      .map((r) => ({
        id: String(r.id),
        owner: String(r.owner),
        name: String(r.name),
        time: Number(r.time),
        shared: !!r.shared,
      }))
  }
  function members(world: string) {
    return db
      .prepare('SELECT id,name,launch FROM pilots JOIN members ON id=pilot WHERE world=?')
      .all(world)
      .map((r) => ({ id: String(r.id), name: String(r.name), launch: !!r.launch, online: false }))
  }
  const put = db.prepare('INSERT INTO flights VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data')
  function create(owner: string, name: string, time: number, ships: StoredShip[] = []) {
    return atomic(() => {
      const id = randomUUID()
      db.prepare('INSERT INTO worlds(id,owner,name,time) VALUES(?,?,?,?)').run(id, owner, name, time)
      db.prepare('INSERT INTO members VALUES(?,?,1)').run(id, owner)
      // A branch is private, with no inherited guests, assignments or write access.
      for (const ship of ships) {
        const copy = { ...ship, id: randomUUID(), pilot: null, source: ship.id, fork: time }
        put.run(copy.id, id, JSON.stringify(copy))
      }
      return id
    })
  }
  function persist(world: World, ships: StoredShip[]) {
    atomic(() => {
      db.prepare('UPDATE worlds SET time=?,shared=? WHERE id=?').run(
        world.time,
        Number(world.shared),
        world.id,
      )
      for (const ship of ships) {
        const encoded = JSON.stringify(ship)
        // Refuse to replace the last recoverable state with an invalid snapshot.
        decode(encoded)
        put.run(ship.id, world.id, encoded)
      }
    })
  }
  function saves(world: string) {
    return db
      .prepare('SELECT id,name,time FROM snapshots WHERE world=? ORDER BY rowid DESC')
      .all(world)
      .map((r) => ({ id: String(r.id), name: String(r.name), time: Number(r.time) }))
  }
  function save(world: World, name: string, kind: 'manual' | 'periodic' | 'hosting') {
    const { slot, limit } = {
      manual: { slot: 0, limit: 12 },
      periodic: { slot: 1, limit: 6 },
      hosting: { slot: 2, limit: 3 },
    }[kind]
    atomic(() => {
      db.prepare(
        `INSERT INTO snapshots SELECT ?,?,?,?,?,json_group_array(json(data)) FROM flights WHERE world=?`,
      ).run(randomUUID(), world.id, name, world.time, slot, world.id)
      db.prepare(`DELETE FROM snapshots WHERE rowid IN
        (SELECT rowid FROM snapshots WHERE world=? AND automatic=? ORDER BY rowid DESC LIMIT -1 OFFSET ?)`).run(
        world.id,
        slot,
        limit,
      )
    })
  }
  function branch(world: World, id: string, name: string) {
    const r = db.prepare('SELECT data,time FROM snapshots WHERE world=? AND id=?').get(world.id, id)
    if (!r) return
    const data: unknown = JSON.parse(String(r.data))
    if (!v.is(v.array(storedShip), data)) throw Error('Invalid snapshot')
    return create(world.owner, name, Number(r.time), data)
  }
  // Page by insertion ID so new launches cannot shift the next page.
  function atlas(pilot: string, visiting: string, cursor: number) {
    const rows = db
      .prepare(`SELECT f.rowid AS cursor,w.name,f.data FROM flights f JOIN worlds w ON w.id=f.world
      WHERE (w.shared OR w.owner=? OR w.id=?) AND f.rowid<? ORDER BY f.rowid DESC LIMIT 17`)
      .all(pilot, visiting, cursor)
    const flights: AtlasFlight[] = rows.slice(0, 16).flatMap((row) => {
      try {
        const { id, name, checkpoint, real, status, target, samples, source, fork } = decode(row.data)
        const f = checkpoint.flight
        if (f && f.t > (samples.at(-1)?.[0] ?? -1)) samples.push([f.t, f.body, f.x, f.y, f.z])
        return [
          {
            id,
            name,
            launch: checkpoint.epoch,
            real,
            world: String(row.name),
            status,
            target,
            samples,
            source,
            fork,
          },
        ]
      } catch {
        console.warn('Skipping unreadable atlas row', row.cursor)
        return []
      }
    })
    return { flights, cursor: rows.length > 16 ? Number(rows[15].cursor) : 0 }
  }
  return {
    worlds,
    create,
    persist,
    branch,
    save,
    saves,
    members,
    atlas,
    identify(id: string, name?: string) {
      if (name)
        db.prepare('INSERT INTO pilots VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').run(
          id,
          name,
        )
      const result = db.prepare('SELECT name FROM pilots WHERE id=?').get(id)
      return result ? String(result.name) : ''
    },
    grant(world: string, id: string, launch: boolean) {
      db.prepare('INSERT OR REPLACE INTO members VALUES(?,?,?)').run(world, id, Number(launch))
    },
    remove(world: string, id: string) {
      db.prepare('DELETE FROM members WHERE world=? AND pilot=?').run(world, id)
    },
    load(world: string) {
      return db
        .prepare('SELECT data FROM flights WHERE world=? ORDER BY rowid')
        .all(world)
        .map((r) => decode(r.data))
    },
    close: () => db.close(),
  }
}
export type Archive = ReturnType<typeof archive>
