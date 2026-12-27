import { execFileSync, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { PrismaClient } from '@prisma/client'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function hashAgentToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

async function waitForServer(baseUrl, timeoutMs = 30000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(800),
      })
      if (response.ok) return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  throw new Error('Timed out waiting for API server')
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : {}
  if (!response.ok) {
    throw new Error(body?.error?.message || body?.message || `HTTP ${response.status}`)
  }
  return { body, response }
}

function extractCookie(response) {
  const setCookie = response.headers.get('set-cookie')
  assert(setCookie, 'Setup response did not include a session cookie')
  return setCookie.split(';')[0]
}

function waitForOutput(pattern, getOutput, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const output = getOutput()
      const match = output.match(pattern)
      if (match) {
        clearInterval(timer)
        resolve(match)
        return
      }
      if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer)
        reject(new Error(`Timed out waiting for ${label}\nOutput:\n${output}`))
      }
    }, 100)
  })
}

function waitForExit(child, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      reject(new Error(`Timed out waiting for ${label}`))
    }, timeoutMs)
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(`${label} exited with code ${code ?? 'null'} signal ${signal ?? 'null'}`))
    })
  })
}

function runCli(args, env) {
  return execFileSync(process.execPath, ['packages/agent-cli/dist/index.js', ...args], {
    env,
    encoding: 'utf8',
  })
}

const dir = mkdtempSync(join(tmpdir(), 'koi-agent-cli-login-'))
const dbPath = join(dir, 'login.db')
const databaseUrl = `file:${dbPath}`
const port = 4300 + Math.floor(Math.random() * 1000)
const baseUrl = `http://127.0.0.1:${port}`
const configPath = join(dir, 'agent-config.json')
const noKeychainPath = join(dir, 'no-keychain-bin')
const setupToken = randomBytes(32).toString('base64url')
const env = {
  ...process.env,
  KOI_SETUP_TOKEN: setupToken,
  DATABASE_URL: databaseUrl,
  PORT: String(port),
  HOST: '127.0.0.1',
  WEB_DIST_DIR: join(dir, 'empty-web'),
}
const cliEnv = {
  ...env,
  KOI_AGENT_CONFIG: configPath,
  KOI_MAIL_URL: baseUrl,
  PATH: noKeychainPath,
}

let child = null
let prisma = null

try {
  mkdirSync(env.WEB_DIST_DIR, { recursive: true })
  mkdirSync(noKeychainPath, { recursive: true })
  chmodSync(noKeychainPath, 0o700)

  process.env.DATABASE_URL = databaseUrl
  writeFileSync(dbPath, '', { flag: 'a' })
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    env,
  })

  prisma = new PrismaClient()
  const account = await prisma.account.create({
    data: {
      email: 'agent-login@example.com',
      provider: 'custom',
      status: 'demo',
      authType: 'password',
      displayName: 'Agent Login',
    },
  })
  await prisma.$disconnect()
  prisma = null

  child = spawn('node_modules/.bin/tsx', ['apps/api/src/index.ts'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let apiStdout = ''
  let apiStderr = ''
  child.stdout.on('data', (chunk) => {
    apiStdout += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    apiStderr += chunk.toString()
  })

  try {
    await waitForServer(baseUrl)
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nAPI stdout:\n${apiStdout}\nAPI stderr:\n${apiStderr}`)
  }

  const setup = await requestJson(`${baseUrl}/api/setup`, {
    method: 'POST',
    headers: { 'x-koi-action': 'true' },
    body: JSON.stringify({
      setupToken,
      email: 'admin@example.com',
      displayName: 'Verifier Admin',
      password: 'Correct-Horse-Battery-Staple-2026',
    }),
  })
  const cookie = extractCookie(setup.response)

  execFileSync('npm', ['run', 'build:agent-cli'], {
    env,
    stdio: 'ignore',
  })

  const login = spawn(process.execPath, [
    'packages/agent-cli/dist/index.js',
    'login',
    '--url',
    baseUrl,
    '--agent',
    'Verifier Login Agent',
    '--device',
    'Verifier Device',
  ], {
    env: cliEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let loginStdout = ''
  let loginStderr = ''
  login.stdout.on('data', (chunk) => {
    loginStdout += chunk.toString()
  })
  login.stderr.on('data', (chunk) => {
    loginStderr += chunk.toString()
  })

  const [, userCode] = await waitForOutput(/授权短码：([A-Z0-9-]+)/, () => loginStdout + loginStderr, 12000, 'CLI user code')

  const request = await requestJson(`${baseUrl}/api/agent-auth/device/request?userCode=${encodeURIComponent(userCode)}`, {
    headers: { cookie },
  })
  assert(request.body.status === 'pending', 'Device request should be pending before confirmation')
  assert(request.body.accounts.some((item) => item.id === account.id), 'Authorizable account is missing from device request')

  const approval = await requestJson(`${baseUrl}/api/agent-auth/device/confirm`, {
    method: 'POST',
    headers: { cookie, 'x-koi-action': 'true' },
    body: JSON.stringify({
      userCode,
      agentName: 'Verifier Login Agent',
      mailboxPermissions: [{
        accountId: account.id,
        canRead: true,
        canWrite: true,
        canSend: true,
        canDelete: true,
        canDownloadAttachments: true,
        isDefaultSender: true,
      }],
    }),
  })

  assert(approval.body.status === 'approved', 'Device request should be approved before token delivery')
  await waitForExit(login, 15000, `koi-agent login\nstdout:\n${loginStdout}\nstderr:\n${loginStderr}`)
  assert(loginStdout.includes('授权成功'), 'CLI login did not report success')
  assert(loginStdout.includes('授权邮箱数：1'), 'CLI login did not report authorized mailbox count')

  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  assert(config.baseUrl === baseUrl, 'CLI config baseUrl was not saved')
  assert(config.agentName === 'Verifier Login Agent', 'CLI config agentName was not saved')
  assert(config.tokenStorage === 'file', 'Verifier should force file token storage')
  assert(config.token?.startsWith('lm_'), 'CLI config token was not saved')
  assert(config.mailboxes?.[0]?.accountId === account.id, 'CLI config mailbox snapshot was not saved')
  assert(config.mailboxes?.[0]?.isDefaultSender === true, 'CLI config default sender was not saved')

  const statusOutput = runCli(['status'], cliEnv)
  assert(statusOutput.includes('Token：有效'), 'CLI status did not validate the saved token')
  assert(statusOutput.includes('授权邮箱数：1'), 'CLI status did not show the authorized mailbox')
  assert(statusOutput.includes('agent-login@example.com'), 'CLI status did not list the authorized mailbox email')
  assert(statusOutput.includes('defaultSender=true'), 'CLI status did not show the default sender')

  const tokenOutput = runCli(['token', '--show'], cliEnv).trim()
  assert(tokenOutput === config.token, 'CLI token --show did not read the saved token')

  prisma = new PrismaClient()
  const authorization = await prisma.agentDeviceAuthorization.findUnique({
    where: { id: request.body.request.id },
  })
  assert(authorization?.status === 'claimed', 'CLI did not claim the approved device authorization')
  const credential = await prisma.agentCredential.findFirst({
    where: {
      id: authorization.credentialId,
      type: 'cli_device',
      status: 'active',
      tokenHash: hashAgentToken(config.token),
    },
  })
  assert(credential, 'CLI device credential was not persisted with the expected token hash')
  const permission = await prisma.agentMailboxPermission.findFirst({
    where: {
      agentAppId: credential.agentAppId,
      accountId: account.id,
      canRead: true,
      canWrite: true,
      canSend: true,
      canDelete: true,
      canDownloadAttachments: true,
      isDefaultSender: true,
    },
  })
  assert(permission, 'Agent mailbox permission was not persisted')
  await prisma.$disconnect()
  prisma = null

  console.log('verify-agent-cli-login: ok')
} finally {
  if (prisma) await prisma.$disconnect().catch(() => undefined)
  if (child && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGTERM')
    await exited
  }
  rmSync(dir, { recursive: true, force: true })
}
