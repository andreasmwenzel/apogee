import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

// Only runtime sources from the index and the outputs of a clean Vite build.
// Never sweep the checkout, local Convex state or installed workspace dependencies.
const sources = execFileSync('git', ['ls-files', '-z', '--', 'server', 'src', 'convex'], { encoding: 'utf8' })
  .split('\0')
  .filter((path) => path.endsWith('.ts') && !path.includes('/_generated/'))
const assets = globSync('dist/**/*').filter(
  (file) => !lstatSync(file).isDirectory() && file !== 'dist/Apogee.html',
)
for (const file of [
  'dist/index.html',
  'dist/flight-assets.txt',
  'dist/web/index.html',
  'dist/web/systems.html',
  'dist/LICENSES.txt',
]) {
  if (!assets.includes(file)) throw Error('Missing build output: ' + file)
}
for (const file of assets) {
  if (file !== 'dist/web/_app/version.json' && !/\.(html|txt|js|css|svg|png|woff2?)$/.test(file))
    throw Error('Unexpected build output: ' + file)
}
const files = [
  ...sources,
  ...assets,
  'package.json',
  'package-lock.json',
  'src/ui/package.json',
  'convex.json',
  'convex/tsconfig.json',
  'LICENSE',
  'THIRD_PARTY.md',
  'docs/releases.md',
]
for (const path of [...files, 'dist/Apogee.html']) {
  if (!existsSync(path) || !lstatSync(path).isFile()) throw Error('Missing or unsafe release input: ' + path)
}
mkdirSync('releases', { recursive: true })
const archive = 'apogee-hosted.tar.gz'
copyFileSync('dist/Apogee.html', 'releases/Apogee.html')
execFileSync('tar', ['-czf', join('releases', archive), '--', ...files.sort()])
const sums = ['Apogee.html', archive].map((name) => {
  const digest = createHash('sha256')
    .update(readFileSync(join('releases', name)))
    .digest('hex')
  return digest + '  ' + name + '\n'
})
writeFileSync('releases/SHA256SUMS', sums.join(''))
console.log('Packaged offline and hosted builds in releases/')
