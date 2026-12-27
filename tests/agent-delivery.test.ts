import type Koa from 'koa'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { executeConfirmedMessage, sendAgentMessage } from '../apps/api/src/modules/agents/delivery'

const db = vi.hoisted(() => ({
  account: { findUnique: vi.fn() },
  agentApp: { findUnique: vi.fn() },
  agentMailboxPermission: { findFirst: vi.fn() },
  systemSetting: { findMany: vi.fn() },
  agentOperation: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  mailAttachment: { findMany: vi.fn() },
  sentMessage: { findMany: vi.fn() },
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
const confirmedMetadata = {
  agentAppId: agent.id, credentialId: agent.credentialId, confirmationStatus: 'confirmed',
  to: payload.to, attachmentCount: 0, attachmentTotalBytes: 0,
}
const creator = { id: agent.createdByUserId, status: 'active', role: 'user' }
const operation = {
  id: 'operation', agentAppId: agent.id, accountId: payload.accountId,
  type: 'send_message', status: 'confirmed', payloadJson: JSON.stringify(payload),
}

beforeEach(() => {
  vi.resetAllMocks()
  db.account.findUnique.mockResolvedValue({ id: payload.accountId, status: 'connected' })
  db.agentApp.findUnique.mockResolvedValue({ status: 'active', createdBy: creator })
  db.systemSetting.findMany.mockResolvedValue([{ key: 'allowUserSend', value: 'true' }])
  // An empty mailbox scope cannot match even an existing grant.
  db.agentMailboxPermission.findFirst.mockImplementation(async ({ where }) =>
    where.account.id?.in?.length === 0 ? null : { account: { status: 'connected' } })
  db.agentOperation.findUnique.mockResolvedValue(operation)
  db.agentOperation.update.mockResolvedValue({})
  db.agentOperation.updateMany.mockResolvedValue({ count: 1 })
  db.auditLog.create.mockResolvedValue({})
})

describe.each(['agent', 'mcp'] as const)('%s messages without a body', channel => {
  const delivery = { ctx, agent, channel }
  const message = { accountId: payload.accountId, to: payload.to, subject: 'Files' }
  const file = { filename: 'note.txt', contentType: 'text/plain', size: 2 }

  beforeEach(() => {
    db.sentMessage.findMany.mockResolvedValue([])
    db.agentOperation.create.mockImplementation(async ({ data }) => ({ id: 'pending', ...data }))
  })

  it('loads the uploaded attachment for confirmation', async () => {
    db.mailAttachment.findMany.mockResolvedValue([
      { ...file, id: 'upload', content: Buffer.from('hi'), scanStatus: 'clean' },
    ])
    const result = await sendAgentMessage(delivery, { ...message, draftAttachmentIds: [' upload ', 'upload'] })
    expect(db.mailAttachment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { accountId: message.accountId, source: 'draft', id: { in: ['upload'] } },
    }))
    expect(result).toMatchObject({
      requiresConfirmation: true,
      operation: { payload: { attachments: [{ ...file, contentBase64: 'aGk=' }] } },
    })
  })

  it('accepts an inline attachment without looking up uploads', async () => {
    const attachment = { ...file, contentBase64: 'aGk=' }
    const result = await sendAgentMessage(delivery, { ...message, attachments: [attachment] })
    expect(result).toMatchObject({
      requiresConfirmation: true,
      operation: { payload: { attachments: [attachment] } },
    })
    expect(db.mailAttachment.findMany).not.toHaveBeenCalled()
  })

  it.each([
    [{ draftAttachmentIds: ['missing'] }, 'ATTACHMENT_REFERENCE_INVALID'],
    [{ draftAttachmentIds: 'upload' }, 'ATTACHMENT_IDS_INVALID'],
    [{ draftAttachmentIds: ['  ', null, 42] }, 'MESSAGE_BODY_REQUIRED'],
    [{}, 'MESSAGE_BODY_REQUIRED'],
  ] as const)('rejects %j with %s before confirmation', async (fields, code) => {
    db.mailAttachment.findMany.mockResolvedValue([])
    await expect(sendAgentMessage(delivery, { ...message, ...fields })).rejects.toMatchObject({ data: { code } })
    expect(db.agentOperation.create).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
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

it.each(['agent', 'mcp'] as const)('warns %s about partial delivery and consumes the confirmation', async channel => {
  const result = {
    ok: false, partial: true, warning: 'private SMTP diagnostic', sentMessageId: 'sent-row',
    recipients: { accepted: [payload.to], rejected: ['other@example.com'] },
  }
  send.mockResolvedValue(result)
  expect(await executeConfirmedMessage({ ctx, agent, channel }, 'operation')).toMatchObject({
    ok: false, partial: true, retryable: false, warning: result.warning, operationId: 'operation', result,
  })
  expect(db.agentOperation.update).toHaveBeenCalledWith({
    where: { id: 'operation' }, data: { status: 'executed', executedAt: expect.any(Date) },
  })
  const log = db.auditLog.create.mock.calls[0][0].data
  expect(log).toMatchObject({
    action: channel === 'agent' ? 'agent.send.partial' : 'mcp.send_message.partial', status: 'partial',
    errorSummary: '邮件发送部分成功',
  })
  expect(JSON.parse(log.metadataJson)).toStrictEqual({ ...confirmedMetadata, sentMessageId: result.sentMessageId })
  expect(JSON.stringify(log)).not.toContain(result.warning)
})

it.each(['agent', 'mcp'] as const)('records a failed %s operation and propagates the send error', async channel => {
  send.mockRejectedValue(new Error('send failed'))
  await expect(executeConfirmedMessage({ ctx, agent, channel }, 'operation')).rejects.toThrow('send failed')
  expect(db.agentOperation.updateMany).toHaveBeenLastCalledWith({
    where: { id: 'operation', status: 'executing' }, data: { status: 'failed', errorSummary: 'send failed' },
  })
  if (channel === 'agent') {
    const log = db.auditLog.create.mock.calls[0][0].data
    expect(log).toMatchObject({ action: 'agent.send.failure', status: 'failure', errorSummary: '邮件发送失败' })
    expect(JSON.parse(log.metadataJson)).toStrictEqual(confirmedMetadata)
    expect(JSON.stringify(log)).not.toContain('send failed')
  } else {
    expect(db.auditLog.create).not.toHaveBeenCalled()
  }
})

describe.each(['send_message', 'reply_message'] as const)('confirmed %s', type => {
  const source = type === 'reply_message' ? {
    id: 'source', accountId: 'inbox', messageId: '<original@example.com>', referencesJson: '[]',
    subject: 'Original', fromAddress: payload.to, fromName: null, isDeleted: false,
  } : undefined

  beforeEach(() => {
    db.agentOperation.findUnique.mockResolvedValue({ ...operation, type, targetId: source?.id ?? null })
  })

  async function expectDenied(code = 'AGENT_MAILBOX_PERMISSION_REQUIRED') {
    await expect(executeConfirmedMessage({
      ctx, agent, channel: source ? 'mcp' : 'agent', source,
    }, operation.id)).rejects.toMatchObject({ data: { code } })
    expect(db.agentOperation.updateMany).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  }

  it('rejects a disabled agent despite the active request identity', async () => {
    db.agentApp.findUnique.mockResolvedValue({ status: 'disabled', createdBy: creator })
    await expectDenied('AGENT_DISABLED')
  })

  it('rejects a revoked canSend grant on the confirmed sender mailbox', async () => {
    db.agentMailboxPermission.findFirst.mockResolvedValue(null)
    await expectDenied()
    expect(db.agentMailboxPermission.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ agentAppId: agent.id, accountId: payload.accountId, canSend: true }),
    }))
  })

  it('rejects a disabled creator', async () => {
    db.agentApp.findUnique.mockResolvedValue({ status: 'active', createdBy: { ...creator, status: 'disabled' } })
    await expectDenied()
  })

  it('rejects a regular user when sending has been turned off', async () => {
    db.systemSetting.findMany.mockResolvedValue([{ key: 'allowUserSend', value: 'false' }])
    await expectDenied()
  })
})

it('does not consume the confirmation when the account is disabled', async () => {
  db.account.findUnique.mockResolvedValue({ id: payload.accountId, status: 'disabled' })
  await expect(executeConfirmedMessage({ ctx, agent, channel: 'agent' }, 'operation')).rejects.toMatchObject({
    data: { code: 'ACCOUNT_DISABLED' },
  })
  expect(db.agentOperation.updateMany).not.toHaveBeenCalled()
  expect(send).not.toHaveBeenCalled()
})

it('does not mark a delivered message failed if recording success throws', async () => {
  send.mockResolvedValue({ messageId: 'sent' })
  db.agentOperation.update.mockRejectedValue(new Error('database unavailable'))
  await expect(executeConfirmedMessage({ ctx, agent, channel: 'mcp' }, 'operation')).rejects.toThrow('database unavailable')
  expect(send).toHaveBeenCalledTimes(1)
  expect(db.agentOperation.updateMany).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    data: { status: 'executing', executedAt: expect.any(Date) },
  }))
})
