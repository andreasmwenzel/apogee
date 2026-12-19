// Produce a separate double-clickable game alongside the standard web build.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const read = (p: string) => readFileSync('dist/' + p, 'utf8')
const data = (p: string, type: string) =>
  'data:' + type + ';base64,' + readFileSync('dist/' + p).toString('base64')
const css = (path: string) =>
  read(path).replace(
    /url\(\/?(assets\/[^)]+\.(woff2?))\)/g,
    (_, font: string, type: string) => 'url(' + data(font, 'font/' + type) + ')',
  )
const script = (path: string) => {
  const source = read(path)
  // A separate chunk cannot load from a single file.
  if (/(?:^|;)\s*import\b(?![.(])/.test(source)) throw Error('The game entry must not import other chunks')
  return source
    .replace(/\/(pad|sky|orbit|terrain|terra)\.png/g, (_, file: string) => data(file + '.png', 'image/png'))
    .replace(/<\/script/gi, '<\\/script')
}
// Keep the notices with both the web distribution and the single-file game.
const licenses = [
  'Apogee — Copyright © 2026 Andreas Wenzel and Apogee contributors',
  'GPL-3.0-only · Source: https://github.com/andreasmwenzel/apogee',
  readFileSync('LICENSE', 'utf8'),
  ...[
    'three',
    'fflate',
    'lucide',
    '@fontsource-variable/inter-tight',
    '@fontsource-variable/orbitron',
    '@fontsource/space-mono',
  ].map((name) => name + '\n' + readFileSync(`node_modules/${name}/LICENSE`, 'utf8')),
  'svelte\n' + readFileSync('node_modules/svelte/LICENSE.md', 'utf8'),
  'valibot\n' + readFileSync('node_modules/valibot/LICENSE.md', 'utf8'),
].join('\n\n')
const hosted = [
  licenses,
  'convex\n' + readFileSync('node_modules/convex/LICENSE', 'utf8'),
  '@sentry/browser\n' + readFileSync('node_modules/@sentry/browser/LICENSE', 'utf8'),
  ...['@sveltejs/kit', 'convex-svelte'].map(
    (name) => name + '\n' + readFileSync('web/node_modules/' + name + '/LICENSE', 'utf8'),
  ),
]
writeFileSync('dist/LICENSES.txt', hosted.join('\n\n'))

// The hosted welcome screen warms the same files that the game will request.
const assets = [
  ...readdirSync('dist').filter((file) => /\.(png|svg)$/.test(file)),
  ...readdirSync('dist/assets')
    .filter((file) => /\.(js|css|woff2)$/.test(file) && !file.startsWith('sentry-'))
    .map((file) => 'assets/' + file),
]
writeFileSync('dist/flight-assets.txt', assets.map((file) => '/' + file).join('\n'))

const html = read('index.html')
  .replace(
    '</body>',
    () => '<pre hidden>' + licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre></body>',
  )
  .replace(/<link rel="preload".*?>/, '')
  .replaceAll('/mark.svg', data('mark.svg', 'image/svg+xml'))
  .replace(
    /<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/,
    (_, file: string) => '<style>' + css(file) + '</style>',
  )
  .replace(
    /<script type="module"[^>]*src="\/([^"]+)"[^>]*><\/script>/,
    (_, file: string) => '<script type="module">' + script(file) + '</script>',
  )
writeFileSync('dist/Apogee.html', html)
