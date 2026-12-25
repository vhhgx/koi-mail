import { randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { verifyMailboxPrivacy } from './verify-mailbox-privacy.mjs'
import { PrismaClient } from '@prisma/client'

const serverEntry = 'dist/api/apps/api/src/index.js'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function findAvailablePort() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  const port = typeof address === 'object' && address ? address.port : 0
  probe.close()
  await once(probe, 'close')
  if (!port) throw new Error('could not allocate runtime verification port')
  return port
}

async function waitForHttp(url) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < 30_000) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) })
      if (response.status < 500) return
    } catch {
      await delay(200)
    }
  }
  throw new Error(`timed out waiting for ${url}`)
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
  return { response, body }
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return
  try {
    process.kill(-child.pid, 'SIGINT')
  } catch {
    child.kill('SIGINT')
  }
  await Promise.race([once(child, 'exit'), delay(5000)])
  if (child.exitCode === null) child.kill('SIGKILL')
}

const dir = mkdtempSync(join(tmpdir(), 'koi-sync-policy-'))
const dbPath = join(dir, 'runtime.db')
const databaseUrl = `file:${dbPath}`
const port = await findAvailablePort()
const baseUrl = `http://127.0.0.1:${port}`
const setupToken = randomBytes(32).toString('base64url')
const env = {
  ...process.env,
  KOI_SETUP_TOKEN: setupToken,
  DATABASE_URL: databaseUrl,
  HOST: '127.0.0.1',
  PORT: String(port),
  APP_BASE_URL: baseUrl,
  MAIL_SECRET: 'sync-policy-runtime-secret-that-is-long-enough',
  MAIL_SYNC_INTERVAL_MS: '300000',
  DISABLE_MAIL_SCHEDULER: 'false',
  DISABLE_MAIL_IDLE_WATCHERS: 'false',
  GMAIL_CLIENT_ID: 'runtime-test-client-id',
  GMAIL_CLIENT_SECRET: 'runtime-test-client-secret',
}

let server = null
let prisma = null
const serverLogs = []

try {
  writeFileSync(dbPath, '', { flag: 'a' })
  // Windows 上 npx 是 npx.cmd，直接 spawn 'npx' 会 ENOENT。
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['prisma', 'db', 'push', '--skip-generate'], { env, shell: process.platform === 'win32' })
  process.env.DATABASE_URL = databaseUrl
  prisma = new PrismaClient()
  const oauthAccount = await prisma.account.create({
    data: {
      email: 'oauth@example.com',
      provider: 'gmail',
      authType: 'oauth',
      status: 'error',
      lastError: 'invalid_grant: refresh token revoked',
      host: 'imap.gmail.com',
      port: 993,
      username: 'oauth@example.com',
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpUsername: 'oauth@example.com',
      oauthProvider: 'gmail',
      oauthRefreshToken: 'test-token',
      oauthRedirectUri: 'https://old.example.com/api/oauth/gmail/callback',
      idleEnabled: false,
    },
  })
  await prisma.$disconnect()
  prisma = null

  server = spawn(process.execPath, [serverEntry], {
    cwd: process.cwd(),
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout.on('data', (chunk) => serverLogs.push(chunk.toString()))
  server.stderr.on('data', (chunk) => serverLogs.push(chunk.toString()))
  await waitForHttp(`${baseUrl}/api/health`).catch((error) => {
    throw new Error(`${error.message}\n${serverLogs.join('')}`)
  })

  // Exercise the public HTTP contract before any test session exists.
  for (const path of ['accounts', 'emails', 'ai/config', 'admin/users']) {
    const { response, body } = await requestJson(baseUrl + '/api/' + path)
    assert(response.status === 401 && body.error?.message === '请先登录', 'expected authentication error for ' + path)
    assert(response.headers.get('x-content-type-options') === 'nosniff', 'missing response header for ' + path)
  }
  const missing = await fetch(baseUrl + '/api/unknown-route')
  assert(missing.status === 404, 'API paths must not return the SPA fallback')

  const setup = await requestJson(`${baseUrl}/api/setup`, {
    method: 'POST',
    headers: { 'x-koi-action': 'true' },
    body: JSON.stringify({
      setupToken,
      email: 'admin@example.com',
      displayName: 'Sync Policy Verifier',
      password: 'Correct-Horse-Battery-Staple-2026!',
    }),
  })
  assert(setup.response.ok, `setup failed: ${JSON.stringify(setup.body)}`)
  const cookie = (setup.response.headers.get('set-cookie') || '').split(';')[0]
  assert(cookie.includes('koi_session='), 'setup did not create a session cookie')
  const headers = { cookie, 'x-koi-action': 'true' }

  const settingsUrl = baseUrl + '/api/admin/system-settings'
  const before = await requestJson(settingsUrl, { headers })
  const invalidSettings = await requestJson(settingsUrl, {
    method: 'PATCH', headers, body: JSON.stringify({ maxAttachmentDownloadBytes: 101 * 1024 * 1024 }),
  })
  assert(invalidSettings.response.status === 400 && invalidSettings.body.error?.code === 'SYSTEM_SETTING_INVALID', 'invalid download limit')
  const after = await requestJson(settingsUrl, { headers })
  assert(before.response.ok && after.response.ok && after.body.settings.maxAttachmentDownloadBytes === before.body.settings.maxAttachmentDownloadBytes,
    'invalid settings must not be persisted')

  const created = await requestJson(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: 'sync@example.com',
      displayName: 'Sync Policy Account',
      provider: 'custom',
      host: 'imap.example.com',
      port: 993,
      tls: true,
      username: 'sync@example.com',
      password: 'app-password-for-runtime-test',
      smtpHost: 'smtp.example.com',
      smtpPort: 465,
      smtpTls: true,
      smtpUsername: 'sync@example.com',
      idleEnabled: false,
    }),
  })
  assert(created.response.ok, `account create failed: ${JSON.stringify(created.body)}`)
  const accountId = created.body.account.id

  const updated = await requestJson(`${baseUrl}/api/accounts/${accountId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      syncEnabled: false,
      syncFolders: ['INBOX', 'Archive'],
      syncInitialDays: 45,
      syncSpecialFolders: true,
      syncIntervalMs: 60000,
      syncMaxMessages: 125,
      syncMaxBodyChars: 150000,
    }),
  })
  assert(updated.response.ok, `account policy update failed: ${JSON.stringify(updated.body)}`)
  assert(updated.body.account.syncFolders.join(',') === 'INBOX,Archive', 'sync folders were not serialized')
  assert(updated.body.account.syncInitialDays === 45, 'initial sync days were not saved')
  assert(updated.body.account.syncIntervalMs === 60000, 'account interval was not saved')
  assert(updated.body.account.syncMaxMessages === 125, 'message limit was not saved')
  assert(updated.body.account.syncMaxBodyChars === 150000, 'body limit was not saved')

  const invalid = await requestJson(`${baseUrl}/api/accounts/${accountId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ syncFolders: [] }),
  })
  assert(invalid.response.status === 400, 'empty sync folder selection should be rejected')
  assert(invalid.body.error?.code === 'ACCOUNT_SYNC_FOLDERS_REQUIRED', 'empty folder error code is wrong')

  const manualSync = await requestJson(`${baseUrl}/api/accounts/${accountId}/sync`, {
    method: 'POST',
    headers,
    body: '{}',
  })
  assert(manualSync.response.ok, `configured sync failed: ${JSON.stringify(manualSync.body)}`)
  assert(manualSync.body.folders.join(',') === 'INBOX,Archive', 'manual sync did not use configured folders')
  assert(manualSync.body.results.every((result) => result.reason === 'sync-disabled'), 'configured folder results were not returned')

  const enabled = await requestJson(`${baseUrl}/api/accounts/${accountId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ syncEnabled: true }),
  })
  assert(enabled.response.ok, `account enable failed: ${JSON.stringify(enabled.body)}`)

  await delay(100)
  const scheduler = await requestJson(`${baseUrl}/api/scheduler`, { headers })
  assert(scheduler.response.ok, `scheduler request failed: ${JSON.stringify(scheduler.body)}`)
  assert(scheduler.body.scheduler.enabled === true, 'production Koa scheduler is not enabled')
  assert(scheduler.body.scheduler.intervalMs === 300000, 'global scheduler interval is wrong')
  assert(scheduler.body.scheduler.tickIntervalMs === 60000, 'account interval did not adjust scheduler tick')

  const diagnostics = await requestJson(`${baseUrl}/api/accounts/${oauthAccount.id}/diagnostics`, { headers })
  assert(diagnostics.response.ok, `OAuth diagnostics failed: ${JSON.stringify(diagnostics.body)}`)
  assert(diagnostics.body.oauth.needsReconnect === true, 'OAuth reconnect was not detected')
  assert(diagnostics.body.oauth.redirectUriMismatch === true, 'OAuth redirect URI mismatch was not detected')

  const oauthStart = await fetch(`${baseUrl}/api/oauth/gmail/start?accountId=${encodeURIComponent(oauthAccount.id)}`, {
    headers,
    redirect: 'manual',
  })
  const location = oauthStart.headers.get('location') || ''
  const oauthStartText = await oauthStart.text()
  assert(oauthStart.status === 302, `OAuth start should redirect, got ${oauthStart.status}: ${oauthStartText}\n${serverLogs.join('')}`)
  assert(location.startsWith('https://accounts.google.com/'), `OAuth start did not reach provider: ${location}`)
  const oauthCookies = typeof oauthStart.headers.getSetCookie === 'function'
    ? oauthStart.headers.getSetCookie().map((value) => value.split(';')[0])
    : []
  assert(oauthCookies.some((value) => value.startsWith('koi_oauth_context_gmail=')), 'OAuth reconnect context cookie is missing')

  const callback = await fetch(`${baseUrl}/api/oauth/gmail/callback?code=fake-code&state=invalid-state`, {
    headers: { cookie: [cookie, ...oauthCookies].join('; ') },
    redirect: 'manual',
  })
  const callbackLocation = callback.headers.get('location') || ''
  assert(callback.status === 302, `OAuth callback failure should redirect, got ${callback.status}`)
  assert(callbackLocation.startsWith(`/settings?section=accounts&accountId=${encodeURIComponent(oauthAccount.id)}`), `OAuth reconnect did not return to account settings: ${callbackLocation}`)
  assert(callbackLocation.includes('oauth=error'), 'OAuth callback failure was not included in redirect')

  prisma = new PrismaClient()
  const reconnectAudit = await prisma.auditLog.findFirst({
    where: { action: 'account.oauth.reauthorize', accountId: oauthAccount.id },
    orderBy: { createdAt: 'desc' },
  })
  assert(reconnectAudit?.status === 'failure', 'OAuth reconnect failure audit was not written')
  await prisma.$disconnect()
  prisma = null

  await verifyMailboxPrivacy(baseUrl, headers, requestJson, accountId)
  console.log('sync policy, mailbox privacy and production runtime verification ok')
} finally {
  if (prisma) await prisma.$disconnect().catch(() => undefined)
  await stopProcess(server)
  rmSync(dir, { recursive: true, force: true })
}
