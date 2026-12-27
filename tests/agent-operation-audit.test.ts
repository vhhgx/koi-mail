import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import Router from '@koa/router'
import { PrismaClient } from '@prisma/client'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { runSendBridge } from '../apps/api/src/bridges/send'
import { registerAdminAudit } from '../apps/api/src/modules/admin/audit'
import { registerAgentsCompose } from '../apps/api/src/modules/agents/compose'
import { registerAgentsManagement } from '../apps/api/src/modules/agents/management'
import { registerAgentsOperations } from '../apps/api/src/modules/agents/operations'
import { registerMcpRoutes } from '../apps/api/src/modules/mcp/routes'
import { writeAuditLog } from '../apps/api/src/shared/audit'
import { SESSION_COOKIE } from '../apps/api/src/shared/session'
import type { sendMail } from '../server/utils/real-mail'

const agent = { id: 'app-137', credentialId: 'key-23', name: 'Test', createdByUserId: 'owner', requireWriteConfirmation: true }
const account = { id: 'mailbox', status: 'connected', email: 'sender@example.org', smtpHost: 'smtp.example.org', smtpPort: 465 }
const to = 'to@example.org'
const source = { id: 'source', accountId: account.id, messageId: '<source@example.org>', fromAddress: to, subject: 'Original', isDeleted: false }
const testDir = mkdtempSync(join(process.cwd(), '.agent-audit-'))
const databaseUrl = `file:${join(testDir, 'audit.db')}?connection_limit=1`
const sql = new PrismaClient({ datasourceUrl: databaseUrl })
const smtp = vi.hoisted(() => vi.fn())
const db = vi.hoisted(() => ({
  account: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  session: { findUnique: vi.fn() },
  systemSetting: { findMany: vi.fn() },
  email: { findUnique: vi.fn() },
  sentMessage: { create: vi.fn(), update: vi.fn() },
  syncLog: { create: vi.fn() },
}))
vi.mock('../server/utils/prisma', () => ({ prisma: db }))
vi.mock('../apps/api/src/modules/agents/auth', () => ({ requireAgent: async () => agent }))
vi.mock('../apps/api/src/modules/agents/permissions', () => ({
  resolveAgentAccountForActionLocal: async () => ({ accountId: account.id }),
  assertAgentAccountPermissionLocal: async () => {},
  requireAgentEmailPermission: async () => ({ agent }),
  requireAgentEmailPermissionForAgent: async () => ({ accountId: account.id }),
}))
vi.mock('../server/utils/recipient-risk', () => ({ findNewRecipientDomains: async () => [] }))
// Exercise normalization, confirmation replay and mail construction without file storage or network delivery.
vi.mock('../server/utils/attachments', async importOriginal => ({
  ...await importOriginal<typeof import('../server/utils/attachments')>(),
  prepareSentAttachmentRecords: async () => [],
}))
vi.mock('../apps/api/src/bridges/send', async () => ({
  runSendBridge: vi.fn((await import('../server/utils/real-mail')).sendMail),
}))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: smtp }) } }))
vi.mock('../server/utils/retry-queue', () => ({ enqueueRetryJob: async () => null }))
vi.mock('../server/utils/sent-messages', () => ({ createSentMessageAttempt: async () => {} }))

let server: Server
let baseUrl: string
beforeAll(async () => {
  Object.assign(db, { agentApp: sql.agentApp, agentOperation: sql.agentOperation, auditLog: sql.auditLog })
  await sql.$executeRaw`CREATE TABLE AgentApp (
    id TEXT PRIMARY KEY, name TEXT, description TEXT, status TEXT DEFAULT 'active', createdByUserId TEXT,
    callbackUrl TEXT, requireWriteConfirmation BOOLEAN DEFAULT true, allowWriteWithoutConfirmation BOOLEAN DEFAULT false,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME
  )`
  await sql.$executeRaw`CREATE TABLE AgentOperation (
    id TEXT PRIMARY KEY, agentAppId TEXT, type TEXT, status TEXT DEFAULT 'pending', accountId TEXT,
    targetType TEXT, targetId TEXT, payloadJson TEXT, summaryJson TEXT DEFAULT '{}', riskLevel TEXT DEFAULT 'high',
    requestedAt DATETIME DEFAULT CURRENT_TIMESTAMP, expiresAt DATETIME, confirmedByUserId TEXT,
    confirmedAt DATETIME, executedAt DATETIME, errorSummary TEXT
  )`
  await sql.$executeRaw`CREATE TABLE AuditLog (
    id TEXT PRIMARY KEY, actorType TEXT DEFAULT 'user', actorId TEXT, actorEmail TEXT, action TEXT,
    targetType TEXT, targetId TEXT, accountId TEXT, requestId TEXT, ip TEXT, userAgent TEXT,
    status TEXT DEFAULT 'success', errorSummary TEXT, metadataJson TEXT DEFAULT '{}',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  )`
  await sql.agentApp.create({ data: { id: agent.id, name: agent.name } })

  const app = new Koa()
  const router = new Router()
  registerAdminAudit(router)
  registerAgentsManagement(router)
  registerAgentsCompose(router)
  registerAgentsOperations(router)
  registerMcpRoutes(router)
  app.use(bodyParser({ jsonLimit: '3mb' })).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  baseUrl = 'http://127.0.0.1:' + address.port
})

afterAll(async () => {
  server?.close()
  await sql.$disconnect()
  rmSync(testDir, { recursive: true, force: true })
})

beforeEach(async () => {
  vi.clearAllMocks()
  await sql.auditLog.deleteMany()
  await sql.agentOperation.deleteMany()
  db.account.findUnique.mockResolvedValue(account)
  db.account.findUniqueOrThrow.mockResolvedValue(account)
  db.account.findMany.mockResolvedValue([account])
  db.account.update.mockResolvedValue(account)
  db.systemSetting.findMany.mockResolvedValue([{ key: 'allowUserSend', value: 'true' }])
  db.email.findUnique.mockResolvedValue(source)
  db.sentMessage.create.mockResolvedValue({ id: 'sent' })
  db.sentMessage.update.mockResolvedValue({})
  db.syncLog.create.mockResolvedValue({})
  smtp.mockResolvedValue({ messageId: 'delivered' })
})

type Role = 'admin' | 'user'
async function request(path: string, role?: Role, body?: object, status = 200) {
  if (role) {
    db.session.findUnique.mockResolvedValue({
      user: { id: role, role, email: role + '@example.org', status: 'active' },
      lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
    })
  }
  const response = await fetch(baseUrl + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(role ? { cookie: SESSION_COOKIE + '=' + role } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: JSON.stringify(body),
  })
  expect(response.status).toBe(status)
  if (response.ok) return response.json()
  await response.body?.cancel()
}

const bodyText = 'AUDIT_PRIVATE_TEXT_4582'
const bodyHtml = '<p>AUDIT_PRIVATE_HTML_4582</p>'
const filename = 'AUDIT_PRIVATE_4582.bin'
const prefix = Buffer.from('AUDIT_PRIVATE_BINARY_4582')
function sample(size: number) {
  const content = Buffer.alloc(size, 0xa7)
  prefix.copy(content)
  const attachment = { filename, size, contentBase64: content.toString('base64'), contentType: 'application/octet-stream' }
  return { content, args: { accountId: account.id, to, subject: 'AUDIT_PRIVATE_SUBJECT_4582', bodyText, bodyHtml, attachments: [attachment] } }
}

function expectNoSecrets(value: unknown) {
  const json = JSON.stringify(value)
  for (const marker of ['AUDIT_PRIVATE_', prefix.toString('base64').slice(0, 28), [...prefix].join(','), 'contentBase64', '"type":"Buffer"']) {
    expect(json).not.toContain(marker)
  }
}

const auditPaths = ['/api/admin/audit', `/api/admin/agents/${agent.id}/audit`]
type ExpectedLog = { id: string, metadata: object }
async function checkAuditResponses(expected: ExpectedLog[]) {
  for (const path of auditPaths) {
    const response = await request(path, 'admin')
    expectNoSecrets(response)
    for (const { id, metadata } of expected) {
      const row = response.logs.find((log: { id: string }) => log.id === id)
      expect(row, `${path} missing ${id}`).toBeDefined()
      expect(row.metadata).toStrictEqual(metadata)
      expect(row.metadataJson).toBe(JSON.stringify(row.metadata))
    }
  }
}

const routes = [
  { channel: 'agent', reply: false, action: 'agent.send' },
  { channel: 'agent', reply: true, action: 'agent.reply' },
  { channel: 'mcp', reply: false, action: 'mcp.send_message' },
  { channel: 'mcp', reply: true, action: 'mcp.reply_message' },
]
type Route = typeof routes[number]
async function submit({ channel, reply }: Route, args: object) {
  if (channel === 'agent') {
    return request(reply ? '/api/agent/messages/source/reply' : '/api/agent/send', undefined, args)
  }
  const rpc = await request('/api/mcp', undefined, {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: reply ? 'reply_message' : 'send_message', arguments: { ...args, ...(reply ? { emailId: source.id } : {}) } },
  })
  expect(rpc.error).toBeUndefined()
  return JSON.parse(rpc.result.content[0].text)
}

async function exerciseConfirmation(route: Route, role: Role, size: number) {
  const { content, args } = sample(size)
  const sentBefore = smtp.mock.calls.length
  const pending = await submit(route, args)
  expect(pending.requiresConfirmation).toBe(true)
  const operationId = pending.operation.id
  const confirmed = await request(`/api/agent-operations/${operationId}/confirm`, role, {})
  expect(confirmed.requiresAgentRetry).toBe(true)
  expect(smtp).toHaveBeenCalledTimes(sentBefore)
  const result = await submit(route, { operationId })
  expect(result.ok).toBe(true)
  expect(smtp).toHaveBeenCalledTimes(sentBefore + 1)
  const bridge = vi.mocked(runSendBridge).mock.calls.at(-1)![0] as Parameters<typeof sendMail>[0]
  expect(bridge.bodyText).toBe(bodyText)
  expect(bridge.bodyHtml).toBe(bodyHtml)
  expect(bridge.attachments).toHaveLength(1)
  expect(bridge.attachments![0].contentBase64).toBe(args.attachments[0].contentBase64)
  expect(bridge.attachments![0].content.equals(content)).toBe(true)
  const message = smtp.mock.calls.at(-1)![0]
  expect(message.text).toBe(bodyText)
  expect(message.html).toBe(bodyHtml)
  expect(message.attachments[0].content.equals(content)).toBe(true)

  const totals = { to, attachmentCount: 1, attachmentTotalBytes: size }
  const delivery = {
    agentAppId: agent.id, credentialId: agent.credentialId, ...totals,
    ...(route.reply ? { sourceEmailId: source.id, sourceAccountId: account.id } : {}),
  }
  const expected = [
    { action: route.action + '.pending', actorId: agent.id, metadata: { ...delivery, confirmationStatus: 'pending' } },
    {
      action: role + '.agentOperation.' + (route.reply ? 'confirmReply' : 'confirmSend'), actorId: role,
      metadata: { agentAppId: agent.id, type: route.reply ? 'reply_message' : 'send_message', ...totals },
    },
    { action: route.action + '.success', actorId: agent.id, metadata: { ...delivery, confirmationStatus: 'confirmed' } },
  ]
  const rows = await sql.auditLog.findMany({ where: { targetId: operationId } })
  expect(rows).toHaveLength(expected.length)
  expectNoSecrets(rows)
  const measurements = expected.map(({ action, actorId, metadata }) => {
    const row = rows.find(log => log.action === action)
    expect(row).toMatchObject({ actorId, accountId: account.id, targetType: 'agentOperation', status: 'success' })
    const bytes = Buffer.byteLength(row!.metadataJson)
    expect(bytes).toBeLessThan(1024)
    expect(JSON.parse(row!.metadataJson)).toStrictEqual(metadata)
    return { id: row!.id, action, bytes, metadata }
  })
  await checkAuditResponses(measurements)
  return measurements
}

for (const role of ['user', 'admin'] as const) {
  it.each(routes)(role + ' confirms $action with bounded audit metadata', async route => {
    const small = await exerciseConfirmation(route, role, 32)
    const large = await exerciseConfirmation(route, role, 1024 * 1024)
    large.forEach(({ action, bytes, metadata }, index) => {
      expect(Math.abs(bytes - small[index].bytes)).toBeLessThan(64)
      console.info(role, action, { fields: Object.keys(metadata), smallBytes: small[index].bytes, largeBytes: bytes })
    })
  }, 30_000)
}

it.each([
  ['delete_message', 'confirmDelete'],
  ['batch_messages', 'confirmBatch'],
  ['download_attachment', 'confirmAttachmentDownload'],
])('does not copy the %s payload or summary into confirmation metadata', async (type, event) => {
  const raw = JSON.stringify(sample(32).args)
  const operation = await sql.agentOperation.create({
    data: { agentAppId: agent.id, accountId: account.id, type, payloadJson: raw, summaryJson: raw },
  })
  await request(`/api/agent-operations/${operation.id}/confirm`, 'user', {})
  const log = await sql.auditLog.findFirstOrThrow({ where: { targetId: operation.id, action: 'user.agentOperation.' + event } })
  expect(JSON.parse(log.metadataJson)).toStrictEqual({ agentAppId: agent.id, type })
  expectNoSecrets(log)
})

it('refuses an out-of-scope confirmation without changing state or logging approval', async () => {
  const pending = await submit(routes[0], sample(32).args)
  const id = pending.operation.id
  db.account.findMany.mockResolvedValue([])
  await request(`/api/agent-operations/${id}/confirm`, 'user', {}, 403)
  expect((await sql.agentOperation.findUniqueOrThrow({ where: { id } })).status).toBe('pending')
  expect(await sql.auditLog.count({ where: { targetId: id } })).toBe(1)
  expect(smtp).not.toHaveBeenCalled()
})

it.each(auditPaths)('requires admin access and enforces mailbox visibility at %s', async path => {
  await sql.auditLog.create({ data: {
    action: 'agent.send.pending', actorType: 'agent', actorId: agent.id, accountId: 'hidden',
    metadataJson: JSON.stringify({ agentAppId: agent.id }),
  } })
  await request(path, undefined, undefined, 401)
  await request(path, 'user', undefined, 403)
  expect((await request(path, 'admin')).logs).toEqual([])
})

function historicalMetadata() {
  const { args, content } = sample(32)
  const payload = { ...args, attachments: [{ ...args.attachments[0], content }] }
  const ids = { agentAppId: agent.id, type: 'send_message' }
  const metadata = { ...ids, to, attachmentCount: 1, attachmentTotalBytes: content.length }
  return { raw: { ...ids, payload }, metadata }
}

it('filters a full legacy payload at the shared audit writer before persistence', async () => {
  const { raw, metadata } = historicalMetadata()
  const ctx = { get: () => '', ip: '127.0.0.1' } as unknown as Koa.Context
  await writeAuditLog(ctx, {
    actorType: 'user', actorId: 'admin', action: 'admin.agentOperation.confirmSend',
    accountId: account.id, metadata: raw, errorSummary: 'Bcc rejected: AUDIT_PRIVATE_BCC@example.test',
  })
  const row = await sql.auditLog.findFirstOrThrow()
  expect(row.errorSummary).toBe('代理操作异常')
  expect(JSON.parse(row.metadataJson)).toStrictEqual(metadata)
  expectNoSecrets(row)
})

async function seedHistory() {
  const { raw, metadata } = historicalMetadata()
  const base = { accountId: account.id, actorType: 'agent', actorId: agent.id }
  // Span more than one cleanup batch, including a broken row and an unrelated action.
  const rows = Array.from({ length: 6 }, (_, i) => ({
    accountId: account.id, actorType: 'user', actorId: 'admin', id: 'history-' + i,
    action: 'admin.agentOperation.confirmSend', metadataJson: JSON.stringify(raw),
  }))
  await sql.auditLog.createMany({ data: [
    ...rows,
    { ...base, id: 'invalid', action: 'agent.send.pending', metadataJson: '{AUDIT_PRIVATE_BROKEN' },
    { ...base, id: 'partial', action: 'mcp.reply_message.partial', metadataJson: '{}',
      errorSummary: 'Rejected Bcc AUDIT_PRIVATE_BCC@example.test' },
    { ...base, id: 'other', action: 'agent.send.success.extra', metadataJson: '{ "custom": true }', errorSummary: 'unrelated' },
  ] })
  return { rows, metadata }
}

it('redacts both historical response fields before cleanup without rewriting the original rows', async () => {
  const { rows, metadata } = await seedHistory()
  await checkAuditResponses([
    ...rows.map(({ id }) => ({ id, metadata })),
    { id: 'invalid', metadata: {} },
    { id: 'partial', metadata: {} },
  ])
  expect((await sql.auditLog.findUniqueOrThrow({ where: { id: 'partial' } })).errorSummary).toContain('AUDIT_PRIVATE_BCC')
  expect(await sql.auditLog.count({ where: { metadataJson: rows[0].metadataJson } })).toBe(rows.length)
})

async function cleanup(...flags: string[]) {
  const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', 'scripts/sanitize-agent-audit.ts', ...flags], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
  expectNoSecrets(stdout)
}

it('previews without writes, cleans only matching history and performs no updates on rerun', async () => {
  const { rows, metadata } = await seedHistory()
  const snapshot = () => sql.auditLog.findMany({ orderBy: { id: 'asc' } })
  const before = await snapshot()
  await sql.$executeRaw`CREATE TABLE AuditUpdates (id TEXT)`
  await sql.$executeRaw`CREATE TRIGGER count_updates AFTER UPDATE ON AuditLog
    BEGIN INSERT INTO AuditUpdates VALUES (NEW.id); END`
  const updates = () => sql.$queryRaw<{ id: string }[]>`SELECT id FROM AuditUpdates ORDER BY id`
  await cleanup()
  expect(await snapshot()).toEqual(before)
  expect(await updates()).toEqual([])

  await cleanup('--apply')
  const after = await snapshot()
  const changed = [...rows.map(({ id }) => ({ id })), { id: 'invalid' }, { id: 'partial' }]
  expect(await updates()).toEqual(changed)
  expect(after).toEqual(before.map(row => {
    if (row.id === 'other') return row
    if (row.id === 'partial') return { ...row, errorSummary: '邮件发送部分成功' }
    return { ...row, metadataJson: JSON.stringify(row.id === 'invalid' ? {} : metadata) }
  }))
  const bytes = (logs: typeof before) => logs.reduce((sum, log) => sum + Buffer.byteLength(log.metadataJson), 0)
  expect(bytes(after)).toBeLessThan(bytes(before))
  console.info('Audit cleanup', { beforeBytes: bytes(before), afterBytes: bytes(after) })
  await cleanup('--apply')
  expect(await updates()).toEqual(changed)
  expect(await snapshot()).toEqual(after)
}, 30_000)

it.each([1, 3, 7])('paginates tied audit timestamps exactly once at limit %i', async limit => {
  const ids = ['g', 'f', 'e', 'd', 'c', 'b', 'a']
  const action = 'admin.audit.pageFixture'
  const createdAt = new Date('2026-01-01T00:00:00Z')
  await sql.auditLog.createMany({ data: [...ids].reverse().map(id => ({ id, createdAt, action })) })
  await sql.auditLog.create({ data: { action: 'admin.unrelated', createdAt } })
  let cursor: string | null = null
  for (let offset = 0; offset < ids.length; offset += limit) {
    const url = `/api/admin/audit?action=${action}&limit=${limit}${cursor ? '&cursor=' + cursor : ''}`
    const page = await request(url, 'admin')
    const expected = ids.slice(offset, offset + limit)
    expect(page.logs.map((log: { id: string }) => log.id)).toEqual(expected)
    expect(page.nextCursor).toBe(offset + limit < ids.length ? expected.at(-1) : null)
    cursor = page.nextCursor
  }
})
