import type Koa from 'koa'
import { beforeEach, expect, it, vi } from 'vitest'
import { executeConfirmedMessage } from '../apps/api/src/modules/agents/delivery'

const db = vi.hoisted(() => ({
  account: { findUnique: vi.fn() },
  agentOperation: { findUnique: vi.fn(), update: vi.fn() },
  auditLog: { create: vi.fn() },
}))
const send = vi.hoisted(() => vi.fn())
vi.mock('../server/utils/prisma', () => ({ prisma: db }))
vi.mock('../apps/api/src/bridges/send', () => ({ runSendBridge: send }))

const ctx = { get: () => '', ip: '127.0.0.1' } as unknown as Koa.Context
const agent = {
  id: 'agent', credentialId: 'credential', createdByUserId: 'owner', name: 'Test agent',
  status: 'active', requireWriteConfirmation: true, allowWriteWithoutConfirmation: false,
}
const payload = { accountId: 'mailbox', to: 'target@example.com', subject: 'Confirmed', bodyText: 'Hello' }

beforeEach(() => {
  vi.resetAllMocks()
  db.account.findUnique.mockResolvedValue({ id: payload.accountId, status: 'connected' })
  db.agentOperation.findUnique.mockResolvedValue({
    id: 'operation', agentAppId: agent.id, accountId: payload.accountId,
    type: 'send_message', status: 'confirmed', payloadJson: JSON.stringify(payload),
  })
  db.agentOperation.update.mockResolvedValue({})
  db.auditLog.create.mockResolvedValue({})
})

it.each(['agent', 'mcp'] as const)('sends the approved payload with the original %s identity', async channel => {
  send.mockResolvedValue({ messageId: 'sent' })
  const result = await executeConfirmedMessage({ ctx, agent, channel }, 'operation')
  expect(send).toHaveBeenCalledExactlyOnceWith({
    ...payload, attachments: [], senderUserId: agent.createdByUserId, senderAgentAppId: agent.id,
  })
  expect(result).toMatchObject({ ok: true, operationId: 'operation', accountResolution: { reason: 'confirmed_operation' } })
  expect(db.agentOperation.update).toHaveBeenCalledWith({
    where: { id: 'operation' }, data: { status: 'executed', executedAt: expect.any(Date) },
  })
  expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({
    action: channel === 'agent' ? 'agent.send.success' : 'mcp.send_message.success',
    actorId: agent.id, targetType: 'agentOperation', targetId: 'operation',
  })
})

it.each(['agent', 'mcp'] as const)('records a failed %s operation and propagates the send error', async channel => {
  send.mockRejectedValue(new Error('send failed'))
  await expect(executeConfirmedMessage({ ctx, agent, channel }, 'operation')).rejects.toThrow('send failed')
  expect(db.agentOperation.update).toHaveBeenCalledExactlyOnceWith({
    where: { id: 'operation' }, data: { status: 'failed', errorSummary: 'send failed' },
  })
  if (channel === 'agent') {
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ action: 'agent.send.failure', status: 'failure' })
  } else {
    expect(db.auditLog.create).not.toHaveBeenCalled()
  }
})
