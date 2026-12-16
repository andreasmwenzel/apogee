// Produce a separate double-clickable game alongside the standard web build.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (p: string) => readFileSync('dist/' + p, 'utf8')
const data = (p: string, type: string) =>
  'data:' + type + ';base64,' + readFileSync('dist/' + p).toString('base64')
const css = (path: string) =>
  read(path).replace(
    /url\(\/?(assets\/[^)]+\.(woff2?))\)/g,
    (_, font: string, type: string) => 'url(' + data(font, 'font/' + type) + ')',
  )
const script = (path: string) =>
  read(path)
    .replace(/\/(pad|sky|orbit|terrain|terra)\.png/g, (_, file: string) => data(file + '.png', 'image/png'))
    .replace(/<\/script/gi, '<\\/script')
const html = read('index.html')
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
