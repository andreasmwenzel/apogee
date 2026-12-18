// Offline replay of authoritative 60 Hz sessions. Requires Chrome and FFmpeg.
import { build } from 'vite'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { design } from '../../../src/vehicle/parts.ts'
import { measure } from '../../../src/flight/sim.ts'
import { required } from '../../../src/required.ts'
import { FlightRoom } from '../../../server/cooperative.ts'
import { launchChrome } from '../../browser-helpers.ts'
import type * as Cameras from './cameras.ts'

declare global {
  interface Window {
    LaunchFilm: typeof Cameras
  }
}
const room = new FlightRoom()
const pilots = [
  { boost: 0, paint: 5, fins: 2 },
  { tank: 2, engine: 2, boost: 2, paint: 0 },
  { boost: 3, paint: 1, fins: 5 },
].map((parts) => {
  const p = room.join({ bufferedAmount: 0, send() {}, terminate() {}, ping() {} })
  room.input(p, { seq: 1, command: { type: 'ready', value: design(parts) } })
  return p
})
room.input(pilots[0], { seq: 2, command: { type: 'launchTogether' } })
const ships = pilots.map((p) => required(p.session.state.f))
const scratch = await mkdtemp(join(tmpdir(), 'apogee-film-'))
const browser = await launchChrome('canvas')
try {
  await build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    build: {
      outDir: scratch,
      lib: {
        entry: 'tests/harness/launch/cameras.ts',
        name: 'LaunchFilm',
        formats: ['iife'],
        fileName: () => 'cameras.js',
      },
    },
  })
  const page = await browser.newPage()
  await page.route('https://film.test/**', async (route) => {
    const p = new URL(route.request().url()).pathname
    if (p === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<canvas id="scene"></canvas><canvas id="model"></canvas>',
      })
    if (p === '/font.woff2')
      return route.fulfill({
        path: 'node_modules/@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2',
      })
    if (/^\/[a-z]+\.png$/.test(p)) return route.fulfill({ path: 'public' + p })
    await route.abort()
  })
  await page.goto('https://film.test/')
  await page.addScriptTag({ path: join(scratch, 'cameras.js') })
  await page.evaluate(() => window.LaunchFilm.prepare())
  const fps = 30
  const encoder = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'mjpeg',
      '-i',
      '-',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-crf',
      '17',
      '-preset',
      'fast',
      '-movflags',
      '+faststart',
      '-n',
      process.argv[2] ?? 'launch.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const done = once(encoder, 'exit')
  try {
    for (let frame = 0; frame < 34 * fps; frame++) {
      const tick = frame < 9 * fps ? (frame - 3 * fps) * 2 : 360 + (frame - 9 * fps) * 8
      while (room.clock.tick < tick) {
        for (const [i, f] of ships.entries()) {
          if (f.end) throw Error(f.end)
          const p = pilots[i]
          if (f.stages.length > 1 && !f.stages[0].fuel)
            room.input(p, { seq: p.ack + 1, command: { type: 'stage' } })
        }
        room.step()
      }
      const data = await page.evaluate((args) => window.LaunchFilm.frame(args), { ships, t: tick / 60 })
      if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain')
      if (frame % 150 === 0)
        console.log(
          frame,
          ships.map((f) => Math.round(measure(f).alt)),
        )
    }
  } finally {
    encoder.stdin.end()
  }
  if ((await done)[0] !== 0 || ships.some((f) => measure(f).alt < f.b.H))
    throw Error('Incomplete launch film')
} finally {
  await browser.close()
  await rm(scratch, { recursive: true, force: true })
}
