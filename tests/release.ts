import { strict as assert } from 'node:assert'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'

const cwd = mkdtempSync(join(tmpdir(), 'apogee-release-'))
try {
  const sums = ['Apogee.html', 'apogee-hosted.tar.gz'].map((file) => {
    const bytes = readFileSync(join('releases', file))
    return createHash('sha256').update(bytes).digest('hex') + '  ' + file + '\n'
  })
  assert.equal(readFileSync('releases/SHA256SUMS', 'utf8'), sums.join(''))
  execFileSync('tar', ['-xzf', resolve('releases/apogee-hosted.tar.gz')], { cwd })
  for (const file of [
    'dist/index.html',
    'dist/systems/index.html',
    'server/start-hosted.ts',
    'convex/systems.ts',
  ]) {
    assert.ok(existsSync(join(cwd, file)), file)
  }
  for (const file of [
    '.env.local',
    '.convex',
    'node_modules',
    'src/systems/node_modules',
    'convex/_generated',
  ]) {
    assert.ok(!existsSync(join(cwd, file)), file)
  }
  execFileSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--prefer-offline'], {
    cwd,
    stdio: 'inherit',
  })
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const address = listener.address()
  assert.ok(address && typeof address === 'object')
  const origin = 'http://127.0.0.1:' + address.port
  listener.close()
  await once(listener, 'close')

  const child = spawn(process.execPath, ['server/start-hosted.ts'], {
    cwd,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      PATH: process.env.PATH,
      PORT: String(address.port),
      APOGEE_ORIGIN: origin,
      CONVEX_URL: 'https://example.convex.cloud',
      WORKOS_CLIENT_ID: 'client_test',
    },
  })
  const closed = once(child, 'close')
  try {
    await Promise.race([once(child.stdout, 'data', { signal: AbortSignal.timeout(10000) }), closed])
    assert.equal(child.exitCode, null, 'Packaged server quit before listening')
    const response = await fetch(origin)
    assert.equal(response.status, 200)
    assert.match(await response.text(), /Sign in/)
    assert.equal((await fetch(origin + '/systems')).status, 401)
  } finally {
    child.kill()
    await closed
  }
  console.log('Verified checksums and started the unpacked hosted game with production dependencies.')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
