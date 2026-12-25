import { once } from 'node:events'
import type { Server } from 'node:http'
import Router from '@koa/router'
import Koa from 'koa'
import bodyParser from 'koa-bodyparser'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { registerAgentsMessages } from '../apps/api/src/modules/agents/messages'
import { registerMcpRoutes } from '../apps/api/src/modules/mcp/routes'

const { db, permission, syncRemote } = vi.hoisted(() => ({
  db: {
    email: { findUnique: vi.fn(), update: vi.fn() },
    agentOperation: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  },
  permission: vi.fn(),
  syncRemote: vi.fn(),
}))
const agent = { id: 'agent', name: 'Test' }
vi.mock('../server/utils/prisma', () => ({ prisma: db }))
vi.mock('../server/utils/real-mail', () => ({ syncRemoteEmailState: syncRemote }))
vi.mock('../apps/api/src/modules/agents/auth', () => ({ requireAgent: async () => agent }))
vi.mock('../apps/api/src/modules/agents/audit', () => ({ auditAgentSuccessLocal: vi.fn() }))
vi.mock('../apps/api/src/modules/agents/permissions', () => ({
  requireAgentEmailPermission: permission,
  requireAgentEmailPermissionForAgent: permission,
}))

let server: Server
let baseUrl: string
beforeAll(async () => {
  const app = new Koa()
  const router = new Router()
  registerAgentsMessages(router)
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
  app.use(bodyParser()).use(router.routes())
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  baseUrl = 'http://127.0.0.1:' + address.port
})
afterAll(() => { server?.close() })

const account = { id: 'box', email: 'box@example.org', provider: 'imap', displayName: 'Box' }
const original = {
  id: 'mail', accountId: 'box', subject: 'Test', fromAddress: 'test@example.org',
  folder: 'INBOX', isDeleted: false, isNew: true, isRead: false, labelsJson: null,
}
let email: typeof original
let operation: { id: string, status: string, targetId: string }
beforeEach(() => {
  vi.clearAllMocks()
  email = { ...original }
  permission.mockResolvedValue({ agent, accountId: email.accountId })
  syncRemote.mockResolvedValue({ ok: true })
  db.email.findUnique.mockImplementation(async ({ include }) => ({
    ...email,
    ...(include?.account ? { account } : {}),
  }))
  db.email.update.mockImplementation(async ({ where, data }) => {
    if (where.isDeleted !== undefined && where.isDeleted !== email.isDeleted) {
      throw Object.assign(new Error('No matching email'), { code: 'P2025' })
    }
    email = { ...email, ...data }
    return email
  })
  db.agentOperation.create.mockImplementation(async ({ data }) => {
    operation = { ...data, id: 'op' }
    return operation
  })
  db.agentOperation.findUnique.mockImplementation(async ({ where }) => where.id === operation.id ? { ...operation } : null)
  db.agentOperation.update.mockImplementation(async ({ data }) => Object.assign(operation, data))
})

const entries = ['PATCH', 'DELETE', 'mark_message', 'delete_message'] as const
type Entry = typeof entries[number]
async function submit(entry: Entry, operationId?: string, isDeleted = true) {
  const args = entry === 'PATCH' || entry === 'mark_message'
    ? { isRead: true, isDeleted, operationId }
    : { operationId }
  return requestAction(entry, args)
}

async function requestAction(entry: Entry | 'archive_message', args: Record<string, unknown>) {
  const mcp = entry !== 'PATCH' && entry !== 'DELETE'
  const query = entry === 'DELETE' && args.operationId ? '?operationId=' + args.operationId : ''
  const body = mcp ? {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: entry, arguments: { id: 'mail', ...args } },
  } : args
  const response = await fetch(baseUrl + (mcp ? '/api/mcp' : '/api/agent/messages/mail' + query), {
    method: mcp ? 'POST' : entry,
    headers: { 'content-type': 'application/json' },
    body: entry === 'DELETE' ? undefined : JSON.stringify(body),
  })
  const payload = await response.json() as { result?: { content: { text: string }[] } }
  return payload.result ? JSON.parse(payload.result.content[0].text) : payload
}

it.each(entries)('%s requires a matching confirmation and consumes it once', async (entry) => {
  const mcp = entry === 'mark_message' || entry === 'delete_message'
  const pending = await submit(entry)
  expect(pending).toMatchObject({
    ok: false, requiresConfirmation: true, operation: { id: 'op', type: 'delete_message', targetId: 'mail' },
  })
  if (mcp) expect(pending.operationId).toBe('op')
  const permissions = permission.mock.calls.map(call => call.at(-1))
  expect(permissions).toEqual(entry === 'PATCH' || entry === 'mark_message' ? ['canWrite', 'canDelete'] : ['canDelete'])
  expect(await submit(entry, 'op')).toMatchObject({ error: { data: { code: 'AGENT_DELETE_NOT_CONFIRMED' } } })
  operation.status = 'confirmed'
  operation.targetId = 'other'
  expect(await submit(entry, 'op')).toMatchObject({ error: { data: { code: 'AGENT_DELETE_CONFIRMATION_MISMATCH' } } })
  expect(db.agentOperation.update).not.toHaveBeenCalled()
  expect(db.email.update).not.toHaveBeenCalled()
  expect(syncRemote).not.toHaveBeenCalled()

  operation.targetId = 'mail'
  const result = await submit(entry, 'op')
  expect(result).toMatchObject({ message: { isDeleted: true, isNew: false, isRead: false } })
  if (mcp) expect(result.message).not.toHaveProperty('account')
  else expect(result.message.account).toEqual(account)
  expect(operation.status).toBe('executed')
  expect(await submit(entry, 'op')).toMatchObject({ error: { data: { code: 'EMAIL_NOT_FOUND' } } })
  // Even after restoration the same approval cannot delete the message again.
  email.isDeleted = false
  expect(await submit(entry, 'op')).toMatchObject({ error: { data: { code: 'AGENT_DELETE_NOT_CONFIRMED' } } })
  expect(db.agentOperation.update).toHaveBeenCalledTimes(1)
  expect(db.email.update).toHaveBeenCalledTimes(1)
  expect(syncRemote).toHaveBeenCalledTimes(1)
  expect(syncRemote).toHaveBeenCalledWith('mail', { isDeleted: true, sourceFolder: 'INBOX' })
})

it.each(['PATCH', 'mark_message'] as const)('%s keeps non-delete updates available', async (entry) => {
  email.isDeleted = true
  expect(await submit(entry, undefined, false)).toMatchObject({ message: { isRead: true, isDeleted: false } })
  expect(syncRemote).toHaveBeenCalledWith('mail', { isRead: true, isDeleted: false })
  expect(db.agentOperation.create).not.toHaveBeenCalled()
  expect(permission.mock.calls.map(call => call.at(-1))).toEqual(['canWrite'])
})

it.each(['PATCH', 'mark_message'] as const)('%s syncs flags but keeps local fields out of IMAP', async (entry) => {
  const flags = { isRead: true, isFlagged: true }
  const result = await requestAction(entry, { ...flags, labels: ['work'] })
  expect(result).toMatchObject({ message: { ...flags, isNew: false, labels: ['work'] }, remoteSync: { ok: true } })
  if (entry === 'mark_message') {
    expect(result.message).not.toHaveProperty('subject')
    expect(result.message).not.toHaveProperty('account')
  } else {
    expect(result.message.account).toEqual(account)
  }
  expect(syncRemote).toHaveBeenCalledWith('mail', flags)
  await requestAction(entry, { isRead: false, isFlagged: false })
  expect(syncRemote).toHaveBeenLastCalledWith('mail', { isRead: false, isFlagged: false })
  expect(await requestAction(entry, { isNew: false, labels: [] })).toMatchObject({
    remoteSync: { ok: true, skipped: true, reason: 'no-remote-state-change' },
  })
  expect(syncRemote).toHaveBeenCalledTimes(2)
})

it.each(['PATCH', 'archive_message'] as const)('%s reports the resolved folder or rollback after MOVE', async (entry) => {
  const args = entry === 'PATCH' ? { folder: 'Archive' } : {}
  for (const folder of ['INBOX', 'All Mail']) {
    const outcome = folder === 'INBOX' ? { ok: false, error: 'MOVE failed' } : { ok: true, folder }
    syncRemote.mockImplementationOnce(async () => {
      expect(email.folder).toBe('Archive')
      email = { ...email, folder }
      return outcome
    })
    const result = await requestAction(entry, args)
    expect(result).toMatchObject({ message: { folder }, remoteSync: outcome })
    if (entry === 'archive_message') {
      expect(result).toMatchObject({ ok: outcome.ok, status: outcome.ok ? 'success' : 'failed' })
    }
    expect(syncRemote).toHaveBeenLastCalledWith('mail', { folder: 'Archive', sourceFolder: 'INBOX' })
  }
})

it.each(['DELETE', 'delete_message'] as const)('%s reports a remote failure after confirmed deletion', async (entry) => {
  await submit(entry)
  operation.status = 'confirmed'
  const failure = { ok: false, error: 'STORE failed' }
  syncRemote.mockResolvedValueOnce(failure)
  const result = await submit(entry, 'op')
  expect(result).toMatchObject({ message: { isDeleted: true }, remoteSync: failure })
  if (entry === 'delete_message') expect(result).toMatchObject({ ok: false, status: 'failed' })
  expect(operation.status).toBe('executed')
})

it.each(entries)('%s skips side effects when another request wins the delete race', async (entry) => {
  await submit(entry)
  operation.status = 'confirmed'
  // The request read a live message just before another request deleted it.
  db.email.findUnique.mockResolvedValueOnce({ ...original })
  email.isDeleted = true
  expect(await submit(entry, 'op')).toMatchObject({ error: { data: { code: 'EMAIL_NOT_FOUND' } } })
  expect(db.email.update).toHaveBeenCalledTimes(1)
  expect(email.isNew).toBe(true)
  expect(syncRemote).not.toHaveBeenCalled()
})
