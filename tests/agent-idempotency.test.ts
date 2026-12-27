import type Koa from 'koa'
import { beforeEach, expect, it, vi } from 'vitest'
import { agentIdempotencyMiddleware } from '../apps/api/src/middleware/idempotency'
import { handleKoaMcpJsonRpc } from '../apps/api/src/modules/mcp/protocol'

const db = vi.hoisted(() => ({
  agentCredential: { findUnique: vi.fn(), update: vi.fn() },
  agentApp: { findUnique: vi.fn() },
  agentMailboxPermission: { findFirst: vi.fn() },
  email: { findUnique: vi.fn(), update: vi.fn() },
  idempotencyRecord: {
    findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), deleteMany: vi.fn(),
  },
}))
vi.mock('../server/utils/prisma', () => ({ prisma: db }))
const syncRemote = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('../server/utils/real-mail', () => ({ syncRemoteEmailState: syncRemote }))
vi.mock('../apps/api/src/shared/audit', () => ({ writeAuditLog: vi.fn() }))
vi.mock('../apps/api/src/shared/settings', () => ({
  getSystemSettingsLocal: async () => ({ agentRateLimitPerMinute: 1000 }),
}))

const credential = {
  id: 'key', agentAppId: 'agent', status: 'active', expiresAt: null,
  agentApp: { id: 'agent', name: 'Test', status: 'active' },
}
const email = {
  id: 'mail', accountId: 'box', folder: 'PrivateFolder', isDeleted: false,
  labelsJson: null, attachments: [], bodyText: 'PrivateBody',
}

beforeEach(() => {
  vi.clearAllMocks()
  db.agentCredential.findUnique.mockResolvedValue(credential)
  db.agentCredential.update.mockResolvedValue({})
  db.agentApp.findUnique.mockResolvedValue({ createdBy: null })
  db.agentMailboxPermission.findFirst.mockResolvedValue({ account: { status: 'active' } })
  db.email.findUnique.mockResolvedValue(email)
  db.email.update.mockResolvedValue({ ...email, isRead: true })

  const records = new Map<string, Record<string, unknown>>()
  const cache = db.idempotencyRecord
  cache.deleteMany.mockResolvedValue({ count: 0 })
  cache.findUnique.mockImplementation(async ({ where }) => records.get(where.id))
  cache.create.mockImplementation(async ({ data }) => {
    const record = { ...data, status: 'processing' }
    records.set(data.id, record)
    return record
  })
  cache.update.mockImplementation(async ({ where, data }) => {
    records.set(where.id, { ...records.get(where.id), ...data })
  })
  cache.delete.mockImplementation(async ({ where }) => records.delete(where.id))
})

function context(body: Record<string, unknown>, path = '/api/mcp') {
  const headers: Record<string, string> = {
    authorization: 'Bearer test-key', 'idempotency-key': 'retry-key', 'content-type': 'application/json',
  }
  return {
    method: 'POST', path, request: { body }, status: 200,
    get: (key: string) => headers[key] ?? '', set: vi.fn(),
  } as unknown as Koa.Context
}

async function callTool(name: string, id = 1) {
  const body = {
    jsonrpc: '2.0', id, method: 'tools/call',
    params: { name, arguments: { id: 'mail', isRead: true } },
  }
  const ctx = context(body)
  await agentIdempotencyMiddleware(ctx, async () => {
    ctx.body = await handleKoaMcpJsonRpc(ctx, body)
  })
  return ctx
}

const denials = [
  ['AGENT_API_KEY_REVOKED', 401, () => db.agentCredential.findUnique.mockResolvedValue({ ...credential, status: 'revoked' })],
  ['AGENT_API_KEY_EXPIRED', 401, () => db.agentCredential.findUnique.mockResolvedValue({ ...credential, expiresAt: new Date(0) })],
  ['AGENT_DISABLED', 401, () => db.agentCredential.findUnique.mockResolvedValue({
    ...credential, agentApp: { ...credential.agentApp, status: 'disabled' },
  })],
  ['AGENT_MAILBOX_PERMISSION_REQUIRED', 403, () => db.agentMailboxPermission.findFirst.mockResolvedValue(null)],
] as const

it.each(denials)('never replays a protected MCP read after %s', async (code, statusCode, revoke) => {
  const first = await callTool('read_message')
  expect(JSON.stringify(first.body)).toContain('PrivateBody')
  revoke()
  const retry = await callTool('read_message')
  expect(retry.body).toMatchObject({ id: 1, error: { data: { code, statusCode } } })
  expect(JSON.stringify(retry.body)).not.toContain('PrivateBody')
  expect(retry.set).not.toHaveBeenCalled()
  expect(db.idempotencyRecord.findUnique).not.toHaveBeenCalled()
  expect(db.idempotencyRecord.create).not.toHaveBeenCalled()
})

it.each(denials)('checks cached MCP writes again after %s', async (code, statusCode, revoke) => {
  const first = await callTool('mark_message')
  expect(JSON.stringify(first.body)).toContain('PrivateFolder')
  const allowed = await callTool('mark_message', 2)
  expect(allowed.set).toHaveBeenCalledWith('x-idempotent-replay', 'true')
  expect(allowed.body).toEqual({ ...(first.body as object), id: 2 })
  revoke()
  const retry = await callTool('mark_message')
  expect(retry.body).toMatchObject({ id: 1, error: { data: { code, statusCode } } })
  expect(JSON.stringify(retry.body)).not.toContain('PrivateFolder')
  expect(retry.set).not.toHaveBeenCalled()
  expect(db.email.update).toHaveBeenCalledTimes(1)
  expect(syncRemote).toHaveBeenCalledTimes(1)
  expect(syncRemote).toHaveBeenCalledWith(email.id, { isRead: true })
})

it('checks canSend on the original inferred mailbox before replaying a REST draft', async () => {
  const create = vi.fn()
  const request = async () => {
    const ctx = context({ subject: 'Test' }, '/api/agent/drafts')
    await agentIdempotencyMiddleware(ctx, async () => {
      create()
      ctx.body = { draft: { bodyText: 'PrivateDraft' }, accountResolution: { accountId: 'original', inferred: true } }
    })
    return ctx
  }
  await request()
  db.agentMailboxPermission.findFirst.mockResolvedValue(null)
  await expect(request()).rejects.toMatchObject({ status: 403, data: { code: 'AGENT_MAILBOX_PERMISSION_REQUIRED' } })
  expect(db.agentMailboxPermission.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ agentAppId: 'agent', accountId: 'original', canSend: true }),
  }))
  expect(create).toHaveBeenCalledTimes(1)
})

it('rechecks both mailboxes for an MCP reply and leaves the cached write intact on denial', async () => {
  const deliver = vi.fn()
  const request = async () => {
    const ctx = context({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'reply_message', arguments: { emailId: 'mail', operationId: 'op' } },
    })
    await agentIdempotencyMiddleware(ctx, async () => {
      deliver()
      const text = JSON.stringify({ ok: true, accountResolution: { accountId: 'sender' } })
      ctx.body = { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } }
    })
    return ctx
  }
  const first = await request()
  db.agentMailboxPermission.findFirst.mockResolvedValueOnce(null)
  expect((await request()).body).toMatchObject({ error: { data: { statusCode: 403 } } })
  expect(db.agentMailboxPermission.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.objectContaining({ accountId: 'box', canRead: true }),
  }))

  db.agentMailboxPermission.findFirst.mockResolvedValueOnce({ account: { status: 'active' } }).mockResolvedValueOnce(null)
  expect((await request()).body).toMatchObject({ error: { data: { statusCode: 403 } } })
  expect(db.agentMailboxPermission.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
    where: expect.objectContaining({ accountId: 'sender', canSend: true }),
  }))
  expect((await request()).body).toEqual(first.body)
  expect(deliver).toHaveBeenCalledTimes(1)
})
