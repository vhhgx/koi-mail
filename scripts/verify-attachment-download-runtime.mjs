import { randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PrismaClient } from '@prisma/client'

function assert(condition, message) {
  if (!condition) throw new Error(message)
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

async function request(url, options = {}) {
  return await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  })
}

async function requestJson(url, options = {}) {
  const response = await request(url, options)
  const text = await response.text()
  const body = text ? JSON.parse(text) : {}
  if (!response.ok) {
    throw new Error(body?.error?.message || body?.message || `HTTP ${response.status}`)
  }
  return { response, body }
}

async function expectJsonError(url, options, expectedStatus, expectedCode) {
  const response = await request(url, options)
  const body = await response.json()
  assert(response.status === expectedStatus, `Expected HTTP ${expectedStatus}, got ${response.status}`)
  if (expectedCode) {
    assert(body?.error?.code === expectedCode, `Expected error code ${expectedCode}, got ${body?.error?.code || 'none'}`)
  }
  return body
}

function extractCookie(response) {
  const setCookie = response.headers.get('set-cookie')
  assert(setCookie, 'Setup response did not include a session cookie')
  return setCookie.split(';')[0]
}

function parseStoredZip(buffer) {
  const entries = new Map()
  let offset = 0

  while (offset + 4 <= buffer.length) {
    const signature = buffer.readUInt32LE(offset)
    if (signature === 0x02014b50 || signature === 0x06054b50) break
    assert(signature === 0x04034b50, `Unexpected zip signature 0x${signature.toString(16)} at offset ${offset}`)

    const method = buffer.readUInt16LE(offset + 8)
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const uncompressedSize = buffer.readUInt32LE(offset + 22)
    const filenameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    assert(method === 0, 'Runtime verifier only supports stored zip entries')
    assert(compressedSize === uncompressedSize, 'Stored zip entry size mismatch')

    const filenameStart = offset + 30
    const filenameEnd = filenameStart + filenameLength
    const contentStart = filenameEnd + extraLength
    const contentEnd = contentStart + compressedSize
    const name = buffer.subarray(filenameStart, filenameEnd).toString('utf8')
    const content = buffer.subarray(contentStart, contentEnd)
    entries.set(name, content)
    offset = contentEnd
  }

  return entries
}

async function stopChild(child) {
  if (!child) return
  if (child.exitCode !== null || child.signalCode) return
  child.kill('SIGTERM')
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ])
}

async function seedData(prisma) {
  const account = await prisma.account.create({
    data: {
      email: 'attachment-runtime@example.com',
      provider: 'custom',
      status: 'demo',
      authType: 'password',
      displayName: 'Attachment Runtime',
    },
  })

  const email = await prisma.email.create({
    data: {
      accountId: account.id,
      uid: 1,
      messageId: '<attachment-runtime@example.com>',
      folder: 'inbox',
      subject: 'Attachment runtime verification',
      fromName: 'Runtime Sender',
      fromAddress: 'sender@example.com',
      to: 'attachment-runtime@example.com',
      cc: '',
      date: new Date('2026-07-07T01:00:00.000Z'),
      isRead: false,
      isNew: true,
      isFlagged: false,
      hasAttachment: true,
      labelsJson: JSON.stringify(['Inbox']),
      referencesJson: JSON.stringify([]),
      snippet: 'Mixed attachment download verification.',
      bodyText: 'Mixed attachment download verification.',
      bodyHtml: '<p>Mixed attachment download verification.</p>',
    },
  })

  const clean = await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: email.id,
      filename: 'invoice.txt',
      contentType: 'text/plain',
      size: 13,
      content: Buffer.from('invoice clean'),
      scanStatus: 'clean',
      scanVerdict: 'local_policy_clean',
    },
  })
  const duplicate = await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: email.id,
      filename: 'invoice.txt',
      contentType: 'text/plain',
      size: 17,
      content: Buffer.from('invoice duplicate'),
      scanStatus: 'clean',
      scanVerdict: 'local_policy_clean',
    },
  })
  const unavailable = await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: email.id,
      filename: 'missing.pdf',
      contentType: 'application/pdf',
      size: 128,
      content: null,
      scanStatus: 'clean',
      scanVerdict: 'local_policy_clean',
    },
  })
  const infected = await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: email.id,
      filename: 'blocked.exe',
      contentType: 'application/octet-stream',
      size: 7,
      content: Buffer.from('blocked'),
      scanStatus: 'infected',
      scanVerdict: 'clamav_infected',
      scanDetail: 'Eicar-Test-Signature',
    },
  })

  const failureEmail = await prisma.email.create({
    data: {
      accountId: account.id,
      uid: 2,
      messageId: '<attachment-runtime-failure@example.com>',
      folder: 'inbox',
      subject: 'Attachment runtime failure verification',
      fromName: 'Runtime Sender',
      fromAddress: 'sender@example.com',
      to: 'attachment-runtime@example.com',
      cc: '',
      date: new Date('2026-07-07T02:00:00.000Z'),
      isRead: false,
      isNew: true,
      isFlagged: false,
      hasAttachment: true,
      labelsJson: JSON.stringify(['Inbox']),
      referencesJson: JSON.stringify([]),
      snippet: 'Failure attachment download verification.',
      bodyText: 'Failure attachment download verification.',
      bodyHtml: '<p>Failure attachment download verification.</p>',
    },
  })

  await prisma.mailAttachment.create({
    data: {
      accountId: account.id,
      emailId: failureEmail.id,
      filename: `${'a'.repeat(70000)}.txt`,
      contentType: 'text/plain',
      size: 4,
      content: Buffer.from('boom'),
      scanStatus: 'clean',
      scanVerdict: 'local_policy_clean',
    },
  })

  return { account, email, failureEmail, clean, duplicate, unavailable, infected }
}

const dir = mkdtempSync(join(tmpdir(), 'koi-attachment-download-runtime-'))
const dbPath = join(dir, 'runtime.db')
const databaseUrl = `file:${dbPath}`
const port = 4400 + Math.floor(Math.random() * 1000)
const baseUrl = `http://127.0.0.1:${port}`
const setupToken = randomBytes(32).toString('base64url')
const env = {
  ...process.env,
  KOI_SETUP_TOKEN: setupToken,
  DATABASE_URL: databaseUrl,
  PORT: String(port),
  HOST: '127.0.0.1',
  WEB_DIST_DIR: join(dir, 'empty-web'),
}

let child = null
let prisma = null

try {
  mkdirSync(env.WEB_DIST_DIR, { recursive: true })
  process.env.DATABASE_URL = databaseUrl
  writeFileSync(dbPath, '', { flag: 'a' })
  execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    env,
  })

  prisma = new PrismaClient()
  const seeded = await seedData(prisma)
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
      displayName: 'Attachment Verifier Admin',
      password: 'Attachment-Runtime-Verifier-2026',
    }),
  })
  const cookie = extractCookie(setup.response)
  const authHeaders = { cookie }

  const cleanResponse = await request(`${baseUrl}/api/attachments/${seeded.clean.id}`, {
    headers: authHeaders,
  })
  assert(cleanResponse.ok, `Clean attachment download failed with HTTP ${cleanResponse.status}`)
  assert(cleanResponse.headers.get('content-type')?.startsWith('text/plain'), 'Clean attachment content-type header is wrong')
  assert(cleanResponse.headers.get('x-koi-untrusted-content') === 'true', 'Clean attachment should mark content as untrusted')
  assert(Buffer.from(await cleanResponse.arrayBuffer()).toString('utf8') === 'invoice clean', 'Clean attachment content mismatch')

  await expectJsonError(`${baseUrl}/api/attachments/${seeded.unavailable.id}`, {
    headers: authHeaders,
  }, 404, 'ATTACHMENT_CONTENT_UNAVAILABLE')
  await expectJsonError(`${baseUrl}/api/attachments/${seeded.infected.id}`, {
    headers: authHeaders,
  }, 400, 'ATTACHMENT_SECURITY_BLOCKED')

  const zipResponse = await request(`${baseUrl}/api/emails/${seeded.email.id}/attachments/download-all`, {
    headers: authHeaders,
  })
  assert(zipResponse.ok, `Download-all failed with HTTP ${zipResponse.status}`)
  assert(zipResponse.headers.get('content-type')?.startsWith('application/zip'), 'Download-all content-type header is wrong')
  assert(zipResponse.headers.get('x-koi-untrusted-content') === 'true', 'Download-all should mark content as untrusted')
  const zipEntries = parseStoredZip(Buffer.from(await zipResponse.arrayBuffer()))
  assert(zipEntries.get('invoice.txt')?.toString('utf8') === 'invoice clean', 'Download-all missing first clean attachment')
  assert(zipEntries.get('invoice (2).txt')?.toString('utf8') === 'invoice duplicate', 'Download-all did not preserve duplicate attachment with unique zip name')
  const manifest = JSON.parse(zipEntries.get('manifest.json')?.toString('utf8') || '{}')
  assert(manifest.packagedCount === 2, `Expected 2 packaged attachments, got ${manifest.packagedCount}`)
  assert(manifest.skippedCount === 2, `Expected 2 skipped attachments, got ${manifest.skippedCount}`)
  assert(manifest.skipped.some((item) => item.id === seeded.unavailable.id && item.reason === '附件内容不可用'), 'Manifest missing unavailable skip reason')
  assert(manifest.skipped.some((item) => item.id === seeded.infected.id && item.reason === 'Eicar-Test-Signature'), 'Manifest missing infected skip reason')

  await expectJsonError(`${baseUrl}/api/emails/${seeded.failureEmail.id}/attachments/download-all`, {
    headers: authHeaders,
  }, 500)

  prisma = new PrismaClient()
  const auditLogs = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'asc' },
  })
  assert(auditLogs.some((log) => log.action === 'attachment.download' && log.targetId === seeded.clean.id && log.status === 'success'), 'Missing single attachment download success audit')
  assert(auditLogs.some((log) => log.action === 'attachment.download' && log.targetId === seeded.unavailable.id && log.status === 'failure'), 'Missing unavailable attachment failure audit')
  assert(auditLogs.some((log) => log.action === 'attachment.download' && log.targetId === seeded.infected.id && log.status === 'failure'), 'Missing infected attachment failure audit')
  const partialAudit = auditLogs.find((log) => log.action === 'attachment.download_all.partial' && log.targetId === seeded.email.id && log.status === 'success')
  assert(partialAudit, 'Missing download-all partial audit')
  const partialMetadata = JSON.parse(partialAudit.metadataJson || '{}')
  assert(partialMetadata.packagedCount === 2, 'Download-all partial audit packaged count mismatch')
  assert(partialMetadata.skippedCount === 2, 'Download-all partial audit skipped count mismatch')
  assert(auditLogs.some((log) => log.action === 'attachment.download_all' && log.targetId === seeded.failureEmail.id && log.status === 'failure'), 'Missing download-all failure audit')
  await prisma.$disconnect()
  prisma = null

  console.log('attachment download runtime verification ok')
} finally {
  if (prisma) await prisma.$disconnect().catch(() => undefined)
  await stopChild(child)
  rmSync(dir, { recursive: true, force: true })
}
