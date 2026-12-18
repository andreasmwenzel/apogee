// Remove the MCP adapter when the official server accepts scoped dev keys.
// https://github.com/get-convex/convex-backend/issues/545
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseEnv, promisify } from 'node:util'
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { z } from 'zod'

const [mode, file] = process.argv.slice(2)
function mainEnv() {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    encoding: 'utf8',
  })
  return join(dirname(common.trim()), '.env.local')
}

const envFile = file ?? mainEnv()
const local = parseEnv(readFileSync(envFile, 'utf8'))
const key = local.CONVEX_DEPLOY_KEY
if (!key?.startsWith('dev:')) throw new Error('Expected a Convex development deploy key in ' + envFile)
const root = resolve(import.meta.dirname, '..')
const cli = join(root, 'node_modules/convex/bin/main.js')
const env = { PATH: process.env.PATH, HOME: process.env.HOME, CONVEX_DEPLOY_KEY: key }
const run = promisify(execFile)

async function inspect(...args: string[]) {
  const { stdout, stderr } = await run(process.execPath, [cli, ...args], {
    cwd: root,
    env,
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  })
  // The CLI prints its empty database message to stderr.
  return (stdout || stderr).trim()
}

function server() {
  const mcp = new McpServer({ name: 'apogee-convex', version: '1.0.0' })
  const read = { readOnlyHint: true }
  async function result(...args: string[]) {
    const text = await inspect(...args)
    return { content: [{ type: 'text' as const, text }] }
  }
  mcp.registerTool(
    'status',
    {
      description: 'Check the Apogee development deployment and list deployed function signatures.',
      annotations: read,
    },
    () => result('function-spec'),
  )
  mcp.registerTool(
    'tables',
    {
      description: 'List tables in Apogee development.',
      annotations: read,
    },
    () => result('data'),
  )
  mcp.registerTool(
    'data',
    {
      description: 'Read recent rows from a development table.',
      annotations: read,
      inputSchema: z.object({
        table: z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
        limit: z.number().int().min(1).max(50).default(10),
      }),
    },
    ({ table, limit }) => result('data', table, '--limit', String(limit), '--format', 'json'),
  )
  mcp.registerTool(
    'run',
    {
      description:
        'Run a deployed Apogee function. Mutations and actions can change shared development data.',
      inputSchema: z.object({
        name: z.string().regex(/^[\w/]+:\w+$/),
        args: z.record(z.string(), z.unknown()).default({}),
      }),
    },
    ({ name, args }) => result('run', name, JSON.stringify(args)),
  )
  return mcp
}

if (mode === 'mcp') serveStdio(server)
else if (mode === 'status') console.log(await inspect('function-spec'))
else if (mode === 'dev') execFileSync(process.execPath, [cli, 'dev'], { cwd: root, env, stdio: 'inherit' })
else if (mode === 'play') {
  // Only pass public configuration to the game. The deploy key stays in the launcher.
  const clientId = await inspect('env', 'get', 'WORKOS_CLIENT_ID')
  const { url } = z.object({ url: z.url() }).parse(JSON.parse(await inspect('function-spec')))
  // Failure reports stay off unless .env.local names the Sentry projects.
  const { SENTRY_BROWSER_DSN, SENTRY_SERVER_DSN, SENTRY_CONVEX_DSN } = local
  const reports = {
    SENTRY_BROWSER_DSN,
    SENTRY_SERVER_DSN,
    SENTRY_CONVEX_DSN,
    APOGEE_RELEASE: execFileSync('git', ['describe', '--always', '--dirty'], { encoding: 'utf8' }).trim(),
    APOGEE_ENVIRONMENT: 'development',
  }
  execFileSync(process.execPath, ['server/start.ts'], {
    cwd: root,
    env: {
      ...reports,
      APOGEE_ROOM_KEY: process.env.APOGEE_ROOM_KEY,
      PATH: process.env.PATH,
      WORKOS_CLIENT_ID: clientId,
      CONVEX_URL: url,
    },
    stdio: 'inherit',
  })
} else throw new Error('Expected mcp, status, dev or play')
