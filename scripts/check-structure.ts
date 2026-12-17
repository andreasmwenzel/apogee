import manifest from '../package.json' with { type: 'json' }
import { existsSync, globSync, readFileSync } from 'node:fs'
import { paints } from '../src/vehicle/catalog.ts'

const problems: string[] = []
// Reserve the paint swatches and former default accents for the palette.
// Flames, warning lamps and natural materials can still use their own colors.
const accents = new Set([
  ...paints,
  '#ff743f',
  '#ff763c',
  '#ff7c37',
  '#ff702c',
  '#ff5c12',
  '#e65a24',
  '#ff521c',
])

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
  if (
    /^(src\/(render|orbit-art|approach|descent|ui\/part-library)|art\/concepts)\/.*\.(ts|svelte|py)$/.test(
      path,
    )
  ) {
    for (const [literal, hex] of text.matchAll(/(?:#|0x|(?<=['"]))([\da-f]{6})\b/gi)) {
      if (accents.has('#' + hex.toLowerCase()))
        problems.push(`${path} hardcodes ${literal}. Use the model's paint or a named material.`)
    }
  }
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
