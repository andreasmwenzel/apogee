import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as v from 'valibot'
import { list, record } from '../../src/validation.ts'
import type { Recording } from './flights.ts'

const root = join(import.meta.dirname, '../..')
const script = 'tests/harness/flights.ts'
const recording: v.GenericSchema<unknown, Recording> = v.object({
  missions: v.array(
    v.object({
      name: v.string(),
      entries: v.array(v.object({ tick: v.number(), label: v.string(), data: v.unknown() })),
      error: v.optional(v.string()),
    }),
  ),
  storage: v.record(v.string(), v.string()),
})

export const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 }).trim()

function run(cwd: string) {
  const output = execFileSync(process.execPath, [script], { cwd, encoding: 'utf8', maxBuffer: 2 ** 28 })
  return v.parse(recording, JSON.parse(output))
}
// Fly today's missions with the files on disk, including uncommitted edits.
export const flyWorkingTree = () => run(root)

// Fly today's missions with the game code from another commit. Leaves this checkout alone.
export function flyRevision(ref: string) {
  const dir = mkdtempSync(join(tmpdir(), 'apogee-harness-'))
  try {
    const archive = join(dir, 'source.tar')
    git('archive', '--output=' + archive, ref, 'src', 'package.json')
    execFileSync('tar', ['-xf', archive, '-C', dir])
    mkdirSync(join(dir, 'tests/harness'), { recursive: true })
    copyFileSync(join(root, script), join(dir, script))
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
    return run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export interface Change {
  path: string
  before: unknown
  after: unknown
}
// List every value that differs. An undefined `before` is a field the newer code added.
export function changes(before: unknown, after: unknown, path = ''): Change[] {
  if (Object.is(before, after)) return []
  const at = (key: string | number) => (path ? path + '.' + key : String(key))
  if (list(before) && list(after) && before.length === after.length)
    return before.flatMap((value, i) => changes(value, after[i], at(i)))
  if (record(before) && record(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    return [...keys].flatMap((key) => changes(before[key], after[key], at(key)))
  }
  return [{ path, before, after }]
}
export const added = (change: Change) => change.before === undefined
export function describe({ path, before, after }: Change) {
  const text = (value: unknown) => (JSON.stringify(value) ?? 'missing').slice(0, 120)
  return `${path || 'value'}: ${text(before)} -> ${text(after)}`
}
