import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const [mode, ...args] = process.argv.slice(2)
const flags = args.filter((arg) => arg.startsWith('--'))
const paths = args.filter((arg) => !arg.startsWith('--'))
const staged = flags.includes('--staged')
const all = flags.includes('--all')
const allowed = ['--all', '--staged']
if (mode === 'fmt') allowed.push('--check')
if (mode === 'lint') allowed.push('--fix')

function fail(message: string): never {
  console.error(message)
  process.exit(2)
}

if (
  !['fmt', 'lint', 'fix'].includes(mode) ||
  flags.some((flag) => !allowed.includes(flag)) ||
  Number(staged) + Number(all) + Number(paths.length > 0) > 1
) {
  fail('Usage: npm run fmt|lint|fix -- [--all | --staged | paths...] [--check (fmt) | --fix (lint)]')
}

function git(...args: string[]) {
  return execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean)
}

function changed(): string[] {
  const diff = ['diff', '-z', '--name-only', '--diff-filter=ACMR']
  if (staged) {
    const files = git(...diff, '--cached', '--')
    const dirty = new Set(git('diff', '-z', '--name-only', '--'))
    if (files.some((file) => dirty.has(file))) {
      fail('A staged file also has unstaged changes. Pass paths explicitly to work on the current files.')
    }
    return files
  }
  // A fresh clone, a shallow CI checkout and an offline local repo can have different refs.
  for (const ref of ['origin/main', 'main', 'HEAD']) {
    const result = spawnSync('git', ['merge-base', 'HEAD', ref], { encoding: 'utf8' })
    if (result.status === 0) {
      return [
        ...git(...diff, result.stdout.trim(), '--'),
        ...git('ls-files', '-z', '--others', '--exclude-standard'),
      ]
    }
  }
  return git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
}

const selected = all ? ['.'] : paths.length ? paths : undefined
const changes = selected
  ? []
  : changed().filter(
      (file) =>
        lstatSync(file, { throwIfNoEntry: false })?.isFile() && !/^(dist|releases|node_modules)\//.test(file),
    )

function run(tool: 'oxfmt' | 'oxlint', options: string[], pattern: RegExp) {
  const files = selected ?? changes.filter((file) => pattern.test(file))
  if (!files.length) {
    console.log(tool + ' found no matching changes.')
    return
  }
  // A documentation-only change has nothing for Oxlint. Keep errors for mistyped paths.
  if (!selected || paths.every((file) => existsSync(file))) options.push('--no-error-on-unmatched-pattern')
  const bin = fileURLToPath(new URL('bin/' + tool, import.meta.resolve(tool + '/package.json')))
  const result = spawnSync(process.execPath, [bin, ...options, '--', ...files], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exitCode = result.status ?? 1
}

if (mode !== 'fmt') {
  const options = ['--deny-warnings', '--type-aware']
  if (mode === 'fix' || flags.includes('--fix')) options.push('--fix')
  run('oxlint', options, /\.(?:[cm]?[jt]s|svelte)$/i)
}
if (mode !== 'lint') {
  const options = [flags.includes('--check') ? '--check' : '--write']
  run('oxfmt', options, /\.(?:[cm]?[jt]s|css|html|svelte|md|jsonc?|ya?ml)$/i)
}
