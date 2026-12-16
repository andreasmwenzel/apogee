import manifest from '../package.json' with { type: 'json' }
import { existsSync, globSync, readFileSync } from 'node:fs'

const problems: string[] = []

for (const guide of globSync(['*.md', 'docs/*.md'])) {
  for (const [, command] of readFileSync(guide, 'utf8').matchAll(/\bnpm run ([\w:-]+)/g)) {
    if (!Object.hasOwn(manifest.scripts, command))
      problems.push(guide + ' references missing script ' + command)
  }
}

for (const path of globSync(
  ['{art,scripts,server,src,tests,web/src,web/tests}/**/*.{ts,svelte,css,py}', '*.ts', 'index.html'],
  { exclude: ['**/node_modules/**'] },
)) {
  const text = readFileSync(path, 'utf8')
  const lines = text.split('\n').length - Number(text.endsWith('\n'))
  if (lines > 1000)
    problems.push(`${path} has ${lines} lines. Split it by responsibility to stay within 1000.`)
}

for (const guide of ['AGENTS.md', 'ARCHITECTURE.md']) {
  const text = readFileSync(guide, 'utf8')
  for (const [, path] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (!path.includes('://') && !existsSync(path)) problems.push(`${guide} links to missing path ${path}`)
  }
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
