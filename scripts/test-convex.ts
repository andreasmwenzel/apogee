import { strict as assert } from 'node:assert'
import { generateKeyPairSync } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  readFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const mode = process.argv[2]
if (mode && mode !== '--hosted' && mode !== '--demo' && mode !== '--snapshots')
  throw Error('Expected --hosted, --snapshots or --demo')

// Convex writes deployment selection, generated code and database files beside the project.
// Give each test run its own project, even when a developer has configured hosted dev here.
const cwd = mkdtempSync(join(tmpdir(), 'apogee-convex-'))
// Let the CLI receive Ctrl+C and finish before removing the temporary project.
process.once('SIGINT', () => {
  process.exitCode = 130
})
try {
  // Reuse downloaded backend binaries without inheriting a developer's Convex login.
  const cache = join(homedir(), '.cache', 'convex')
  mkdirSync(cache, { recursive: true })
  mkdirSync(join(cwd, '.cache'))
  symlinkSync(cache, join(cwd, '.cache', 'convex'), 'junction')

  for (const file of ['package.json', 'convex.json']) copyFileSync(file, join(cwd, file))
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'junction')
  symlinkSync(resolve('src'), join(cwd, 'src'), 'junction')
  cpSync('convex', join(cwd, 'convex'), { recursive: true })
  copyFileSync('tests/convex-smoke.ts', join(cwd, 'convex', 'smoke.ts'))

  function convex(...args: string[]) {
    // Use the same backend for setup, schema checks and browser flights.
    // The CLI otherwise contacts the version service even with a cached binary.
    if (args[0] === 'dev') args.push('--local-backend-version', 'precompiled-2026-12-17-eff3605')
    return execFileSync(process.execPath, [resolve('node_modules/convex/bin/main.js'), ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: cwd, CONVEX_AGENT_MODE: 'anonymous' },
    })
  }

  // Seed the disposable backend before Convex evaluates auth.config.ts.
  convex('dev', '--once', '--skip-push')
  convex('env', 'set', 'WORKOS_CLIENT_ID', 'client_apogee_isolated_test')
  convex('env', 'set', 'APOGEE_OWNER_ID', 'user_test_owner')
  convex('dev', '--once', '--typecheck', 'enable')
  const migrate = () => convex('run', 'smoke:check').trim()
  const initial = migrate()
  assert.ok(initial.length > 2)
  if (!mode || mode === '--hosted') {
    assert.equal(convex('run', 'players:current').trim(), '')
    assert.equal(
      convex(
        'run',
        'players:current',
        '--identity',
        JSON.stringify({ subject: 'user_test_owner', client_id: 'client_other', sid: 'session_test' }),
      ).trim(),
      '',
    )
    const invoke = (subject: string, fn: string, args = {}) =>
      convex(
        'run',
        fn.includes(':') ? fn : 'players:' + fn,
        JSON.stringify(args),
        '--identity',
        JSON.stringify({ subject, client_id: 'client_apogee_isolated_test', sid: 'session_test' }),
      ).trim()
    assert.equal(invoke('user_visitor', 'current'), '')
    assert.equal(invoke('user_visitor', 'signIn'), '')
    assert.equal(invoke('user_visitor', 'rename', { displayName: 'Intruder' }), '')
    const named = invoke('user_test_owner', 'rename', { displayName: 'Jo' })
    assert.ok(named.includes(initial) && named.includes('"Jo"'))
    assert.equal(migrate(), initial)
    assert.equal(invoke('user_test_owner', 'current'), named)
    console.log('Owner migration, concurrent creation, persistence and private access passed.')

    const foreign = convex('run', 'smoke:foreignSystem').trim().replaceAll('"', '')
    assert.ok(foreign)
    assert.equal(invoke('user_visitor', 'systems:list'), '')
    assert.equal(
      invoke('user_visitor', 'systems:create', { name: 'Denied', mode: 'career', primaryColor: 'red' }),
      'false',
    )
    assert.equal(invoke('user_test_owner', 'systems:select', { id: foreign }), 'false')
    assert.doesNotMatch(invoke('user_test_owner', 'systems:list'), /Private/)
    console.log('Private solar system reads, creation and selection checks passed.')
  }

  if (mode) {
    convex('run', 'smoke:developer')
    convex('env', 'set', 'APOGEE_GUEST_IDS', 'user_test_guest')
    convex('run', 'players:migrateOwner', JSON.stringify({ workosId: 'user_test_guest', verified: true }))
    const roomKey = crypto.randomUUID()
    convex('env', 'set', 'APOGEE_ROOM_KEY', roomKey)
    writeFileSync(join(cwd, 'room-key'), roomKey, { mode: 0o600 })
    // Only the disposable project trusts this run's synthetic WorkOS tokens.
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const keys = [{ ...publicKey.export({ format: 'jwk' }), alg: 'RS256', use: 'sig', kid: 'test' }]
    const jwks = 'data:application/json;base64,' + Buffer.from(JSON.stringify({ keys })).toString('base64')
    const config = join(cwd, 'convex', 'auth.config.ts')
    writeFileSync(
      config,
      readFileSync(config, 'utf8').replace(/^const jwks = .*$/m, 'const jwks = ' + JSON.stringify(jwks)),
    )
    writeFileSync(join(cwd, 'test.pem'), privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 })
    symlinkSync(resolve('tests'), join(cwd, 'tests'), 'junction')
    const script =
      mode === '--demo'
        ? 'node tests/hosted-fixture.ts'
        : mode === '--snapshots'
          ? 'node tests/hosted-snapshots.ts'
          : 'node tests/hosted.ts && node tests/hosted-snapshots.ts'
    console.log(convex('dev', '--once', '--start', script))
  }
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
