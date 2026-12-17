// Name the source line behind each frame of a minified browser report.
// Check out the reported release first, so the rebuilt file names match.
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import * as v from 'valibot'

const frames = process.argv
  .slice(2)
  .map((arg) => /^\/?((?:_app|assets)\/[\w/.-]+\.js):(\d+):(\d+)$/.exec(arg))
if (!frames.length || frames.includes(null))
  throw Error('Usage: npm run stack -- /assets/index-HASH.js:LINE:COLUMN ...')

const strings = v.array(v.string())
const format = v.object({
  file: v.optional(v.string(), ''),
  version: v.number(),
  sources: strings,
  sourcesContent: strings,
  names: strings,
  mappings: v.string(),
  sourceRoot: v.optional(v.string(), ''),
})
const payload = (file: string) => v.parse(format, JSON.parse(readFileSync(file, 'utf8')))

const vite = resolve('node_modules/vite/bin/vite.js')
const outDir = mkdtempSync(join(tmpdir(), 'apogee-stack-'))
try {
  for (const frame of frames) {
    if (!frame) continue
    const [, file, line, column] = frame
    const web = file.startsWith('_app/')
    const root = web ? 'web/.svelte-kit/output/client' : outDir
    if (!existsSync(join(root, file + '.map'))) {
      const options = ['build', '--sourcemap', 'hidden', '--logLevel', 'error']
      if (!web) options.push('--outDir', outDir, '--emptyOutDir')
      execFileSync(process.execPath, [vite, ...options], { cwd: web ? 'web' : '.', stdio: 'inherit' })
    }
    const map = join(root, file + '.map')
    if (!existsSync(map)) throw Error(file + ' is not in this build. Check out the reported release.')
    const origin = new SourceMap(payload(map)).findOrigin(Number(line), Number(column))
    console.log(
      'fileName' in origin
        ? `${origin.fileName.replace(/^(\.\.\/)+/, '/').replace(process.cwd() + '/', '')}:${origin.lineNumber}:${origin.columnNumber}`
        : 'No source for ' + file,
    )
  }
} finally {
  rmSync(outDir, { recursive: true, force: true })
  // Never leave source maps in the served build.
  for (const file of globSync('dist/web/**/*.map')) rmSync(file)
}
