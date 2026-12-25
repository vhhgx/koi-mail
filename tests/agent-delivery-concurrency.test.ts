import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import Router from '@koa/router'
import { PrismaClient } from '@prisma/client'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { agentIdempotencyMiddleware } from '../apps/api/src/middleware/idempotency'
import { registerAgentsCompose } from '../apps/api/src/modules/agents/compose'
import { registerMcpRoutes } from '../apps/api/src/modules/mcp/routes'

const agent = { id: 'agent', name: 'Test', credentialId: 'credential', createdByUserId: 'owner' }
const account = { id: 'mailbox', status: 'connected', email: 'sender@example.org', smtpHost: 'smtp.example.org', smtpPort: 465 }
const testDir = mkdtempSync(join(tmpdir(), 'agent-delivery-'))
const sql = new PrismaClient({ datasourceUrl: `file:${join(testDir, 'test.db')}?connection_limit=1` })
const smtp = vi.hoisted(() => vi.fn())
const enqueue = vi.hoisted(() => vi.fn(async () => null))
const db = vi.hoisted(() => ({
  account: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  agentApp: { findUnique: async () => ({ status: 'active' }) },
  email: { findUnique: vi.fn() },
  sentMessage: { create: vi.fn(), update: vi.fn() },
  syncLog: { create: vi.fn() },
  auditLog: { create: vi.fn() },
}))
vi.mock('../server/utils/prisma', () => ({ prisma: db }))
vi.mock('../apps/api/src/modules/agents/auth', () => ({ requireAgent: async () => agent }))
vi.mock('../apps/api/src/modules/agents/permissions', () => ({
  assertAgentAccountPermissionLocal: async () => {},
  requireAgentEmailPermission: async () => ({ agent }),
  requireAgentEmailPermissionForAgent: async () => ({ accountId: account.id }),
}))
// Run the bridge's mail implementation in-process, stopping at the SMTP transport.
vi.mock('../apps/api/src/bridges/send', async () => ({
  runSendBridge: (await import('../server/utils/real-mail')).sendMail,
}))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: smtp }) } }))
vi.mock('../server/utils/retry-queue', () => ({ enqueueRetryJob: enqueue }))
vi.mock('../server/utils/sent-messages', () => ({ createSentMessageAttempt: async () => {} }))

let server: Server
let baseUrl: string
beforeAll(async () => {
  Object.assign(db, { agentOperation: sql.agentOperation, idempotencyRecord: sql.idempotencyRecord })
  await sql.$executeRaw`CREATE TABLE AgentOperation (
    id TEXT PRIMARY KEY, agentAppId TEXT, type TEXT, status TEXT, accountId TEXT,
    targetType TEXT, targetId TEXT, payloadJson TEXT, summaryJson TEXT DEFAULT '{}',
    riskLevel TEXT DEFAULT 'high', requestedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    expiresAt DATETIME, confirmedByUserId TEXT, confirmedAt DATETIME, executedAt DATETIME, errorSummary TEXT
  )`
  await sql.$executeRaw`CREATE TABLE IdempotencyRecord (
    id TEXT PRIMARY KEY, actorScopeHash TEXT, key TEXT, method TEXT, path TEXT, requestHash TEXT,
    status TEXT DEFAULT 'processing', responseStatus INTEGER, responseJson TEXT,
    expiresAt DATETIME, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME
  )`
  const app = new Koa()
  const router = new Router()
  registerAgentsCompose(router)
  registerMcpRoutes(router)
  app.use(async (ctx, next) => {
    try {
      await next()
    } catch (error) {
      const failure = error as { status?: number, data?: unknown }
      ctx.status = failure.status ?? 500
      ctx.body = { error: { data: failure.data } }
    }
  })
  app.use(bodyParser()).use(agentIdempotencyMiddleware).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  baseUrl = 'http://127.0.0.1:' + address.port
})

afterAll(async () => {
  server?.close()
  try {
    await sql.$disconnect()
  } finally {
    rmSync(testDir, { recursive: true, force: true })
  }
})

beforeEach(async () => {
  vi.clearAllMocks()
  await sql.agentOperation.deleteMany()
  await sql.idempotencyRecord.deleteMany()
  db.account.findUnique.mockResolvedValue(account)
  db.account.findUniqueOrThrow.mockResolvedValue(account)
  db.account.update.mockResolvedValue(account)
  db.email.findUnique.mockResolvedValue({ id: 'source', accountId: account.id, isDeleted: false })
  db.sentMessage.create.mockResolvedValue({ id: 'sent' })
  db.sentMessage.update.mockResolvedValue({})
  db.auditLog.create.mockResolvedValue({})
  db.syncLog.create.mockResolvedValue({})
  smtp.mockResolvedValue({ messageId: 'delivered' })
})

async function confirm(reply = false) {
  await sql.agentOperation.create({ data: {
    id: 'operation', agentAppId: agent.id, accountId: account.id, status: 'confirmed',
    type: reply ? 'reply_message' : 'send_message', targetId: reply ? 'source' : null,
    payloadJson: JSON.stringify({ accountId: account.id, to: 'to@example.org', subject: 'Confirmed', bodyText: 'Hello' }),
    expiresAt: new Date(Date.now() + 60_000),
  } })
}

async function submit(channel: 'REST' | 'MCP', reply: boolean, key?: string) {
  const path = channel === 'MCP' ? '/api/mcp' : reply ? '/api/agent/messages/source/reply' : '/api/agent/send'
  const args = { operationId: 'operation', ...(reply ? { emailId: 'source' } : {}) }
  const body = channel === 'REST' ? args : {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: reply ? 'reply_message' : 'send_message', arguments: args },
  }
  const response = await fetch(baseUrl + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
  })
  return await response.json() as { ok?: boolean, result?: unknown, error?: { data?: unknown } }
}

const conflict = { code: 'AGENT_SEND_CONFIRMATION_CONFLICT', details: { retryable: false } }
it.each([
  ['REST', 'REST', false, false],
  ['REST', 'REST', false, true],
  ['REST', 'REST', true, false],
  ['REST', 'REST', true, true],
  ['MCP', 'MCP', false, false],
  ['MCP', 'MCP', false, true],
  ['MCP', 'MCP', true, false],
  ['MCP', 'MCP', true, true],
  ['REST', 'MCP', false, false],
  ['REST', 'MCP', false, true],
  ['REST', 'MCP', true, false],
  ['REST', 'MCP', true, true],
] as const)('%s and %s submit once (reply=%s, distinct keys=%s)', async (left, right, reply, keyed) => {
  await confirm(reply)
  // Both requests must have read the same confirmed snapshot before either claims it.
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  db.account.findUnique.mockImplementationOnce(async () => {
    await ready
    return account
  }).mockImplementationOnce(async () => {
    release()
    return account
  })
  const results = await Promise.all([
    submit(left, reply, keyed ? 'request-1' : undefined),
    submit(right, reply, keyed ? 'request-2' : undefined),
  ])
  expect(results.filter(r => r.ok || r.result)).toHaveLength(1)
  expect(results.find(r => r.error)?.error?.data).toMatchObject(conflict)
  expect(await sql.agentOperation.findUnique({ where: { id: 'operation' } })).toMatchObject({ status: 'executed' })
  expect(smtp).toHaveBeenCalledTimes(1)
})

it('reports partial SMTP acceptance and blocks replay of the full confirmed payload', async () => {
  await confirm()
  const payload = { accountId: account.id, to: 'to@example.org', cc: 'copy@example.org', subject: 'Confirmed', bodyText: 'Hello' }
  await sql.agentOperation.update({ where: { id: 'operation' }, data: { payloadJson: JSON.stringify(payload) } })
  smtp.mockResolvedValueOnce({ messageId: 'mixed', accepted: [payload.to], rejected: [payload.cc] })
  expect(await submit('REST', false)).toMatchObject({
    ok: false, partial: true, retryable: false, warning: expect.stringContaining(payload.cc),
    result: { recipients: { accepted: [payload.to], rejected: [payload.cc] } },
  })
  expect((await submit('MCP', false, 'different-key')).error?.data).toMatchObject(conflict)
  expect(smtp).toHaveBeenCalledTimes(1)
})

it('blocks replay after an ambiguous DATA timeout, even after expiry or a stale confirmation', async () => {
  await confirm()
  smtp.mockRejectedValueOnce(Object.assign(new Error('timeout'), { command: 'DATA', code: 'ETIMEDOUT' }))
  expect((await submit('REST', false)).error?.data).toMatchObject({ details: { retryable: false } })
  expect(db.sentMessage.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'unknown' }) }))
  expect(enqueue).not.toHaveBeenCalled()
  await sql.agentOperation.update({ where: { id: 'operation' }, data: { expiresAt: new Date(0) } })
  expect((await submit('MCP', false, 'retry-key')).error?.data).toMatchObject(conflict)
  await sql.agentOperation.update({ where: { id: 'operation' }, data: { status: 'confirmed', expiresAt: null } })
  expect((await submit('REST', false)).error?.data).toMatchObject(conflict)
  expect(smtp).toHaveBeenCalledTimes(1)
})

it.each([
  new Error('transport ended without an SMTP result'),
  Object.assign(new Error('the transport failed after acceptance'), { responseCode: 250, command: 'DATA' }),
  Object.assign(new Error('end of session failed'), { responseCode: 421, command: 'QUIT' }),
  Object.assign(new Error('no final SMTP result'), { command: 'DATA', rejected: ['copy@example.org'] }),
])('never schedules a new delivery for an unconfirmed SMTP outcome: %s', async (error) => {
  await confirm()
  smtp.mockRejectedValueOnce(error)
  expect((await submit('REST', false)).error?.data).toMatchObject({ details: { retryable: false } })
  expect(db.sentMessage.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: 'unknown' }),
  }))
  expect(enqueue).not.toHaveBeenCalled()
  expect((await submit('MCP', false, 'request-again')).error?.data).toMatchObject(conflict)
  expect(smtp).toHaveBeenCalledTimes(1)
})

it('keeps the claim if the confirmation write fails after SMTP delivery', async () => {
  await confirm()
  await sql.$executeRaw`CREATE TRIGGER fail_completion BEFORE UPDATE OF status ON AgentOperation
    WHEN NEW.status = 'executed' BEGIN SELECT RAISE(ABORT, 'injected persistence failure'); END`
  try {
    const first = await submit('REST', false)
    expect(first.error).toBeDefined()
    expect(await sql.agentOperation.findUniqueOrThrow({ where: { id: 'operation' } })).toMatchObject({
      status: 'executing', executedAt: expect.any(Date),
    })
  } finally {
    await sql.$executeRaw`DROP TRIGGER fail_completion`
  }
  expect((await submit('MCP', false, 'after-failure')).error?.data).toMatchObject(conflict)
  expect(smtp).toHaveBeenCalledTimes(1)
  expect(enqueue).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'mail.send' }))
})
