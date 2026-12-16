import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/quality.ts', import.meta.url))

await test('fix handles a documentation-only change and reports mistyped paths', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'apogee-quality-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const fix = (path: string) => spawnSync(process.execPath, [script, 'fix', path], { cwd, encoding: 'utf8' })
  const doc = join(cwd, 'README.md')
  writeFileSync(doc, '# Heading   ')
  assert.equal(fix('README.md').status, 0)
  assert.equal(readFileSync(doc, 'utf8'), '# Heading\n')
  assert.equal(fix('missing.ts').status, 2)
})

await test('formatting covers the branch and worktree without changing the index', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'apogee-quality-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' })
  const fmt = (...args: string[]) =>
    spawnSync(process.execPath, [script, 'fmt', ...args], { cwd, encoding: 'utf8' })
  const write = (file: string, value = 'const n=1') => writeFileSync(join(cwd, file), value)
  const read = (file: string) => readFileSync(join(cwd, file), 'utf8')
  const commit = () =>
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'fixture',
    )
  git('init', '-qb', 'main')
  write('untouched.ts')
  write('deleted.ts')
  git('add', '.')
  commit()
  git('switch', '-qc', 'topic')
  assert.match(fmt().stdout, /no matching changes/)
  write('branch.ts')
  git('rm', '-q', 'deleted.ts')
  git('add', 'branch.ts')
  commit()
  write('staged.ts')
  git('add', 'staged.ts')
  write('new file.ts')
  assert.equal(fmt('--check').status, 1)
  assert.equal(fmt('--staged').status, 0)
  assert.equal(git('show', ':staged.ts'), 'const n=1')
  assert.match(read('staged.ts'), /const n = 1/)
  assert.equal(read('branch.ts'), 'const n=1')
  assert.equal(read('new file.ts'), 'const n=1')
  write('staged.ts', 'const n=2')
  assert.equal(fmt('--staged').status, 2)
  assert.equal(read('staged.ts'), 'const n=2')
  assert.equal(fmt().status, 0)
  assert.equal(fmt('--check').status, 0)
  assert.equal(read('untouched.ts'), 'const n=1')
  for (const name of ['branch.ts', 'new file.ts', 'staged.ts']) assert.match(read(name), /const n = /)
})
