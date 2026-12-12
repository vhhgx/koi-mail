import type Koa from 'koa'
import { assertConfirmedAgentOperationStatusLocal, parseAgentBatchPayload, sameIds } from './confirmation.js'
import { auditAgentSuccessLocal } from './audit.js'
import { createHttpError } from '../../shared/errors.js'
import { normalizeBatchEmailAction } from '../emails/batch-actions.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { serializeAgentOperation } from './operation-service.js'
import { type AgentIdentity } from './types.js'

export async function assertConfirmedAgentDeleteMessageLocal(operationId: string | null | undefined, agent: AgentIdentity, email: {
  id: string
  accountId: string
}) {
  if (!operationId) return false
  const operation = await prisma.agentOperation.findUnique({ where: { id: operationId } })
  if (!operation || operation.agentAppId !== agent.id || operation.type !== 'delete_message' || operation.targetId !== email.id || operation.accountId !== email.accountId) {
    throw createHttpError(403, '删除确认操作不匹配', 'AGENT_DELETE_CONFIRMATION_MISMATCH')
  }
  await assertConfirmedAgentOperationStatusLocal(operation, 'delete')
  return true
}

export async function createAgentDeleteMessageOperationLocal(ctx: Koa.Context, agent: AgentIdentity, email: {
  id: string
  accountId: string
  subject: string
  fromAddress: string
}) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'delete_message',
      status: 'pending',
      accountId: email.accountId,
      targetType: 'email',
      targetId: email.id,
      payloadJson: JSON.stringify({ emailId: email.id, source: 'agent-api' }),
      summaryJson: JSON.stringify({
        agentName: agent.name,
        accountId: email.accountId,
        emailId: email.id,
        subject: email.subject,
        fromAddress: email.fromAddress,
        risks: ['Agent 将删除邮件，请确认邮件来源和业务必要性。'],
      }),
      riskLevel: 'high',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'agent.message.delete.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId: email.accountId,
    metadata: { emailId: email.id, subject: email.subject },
  })
  return serializeAgentOperation(operation)
}

export async function loadAgentBatchEmailsLocal(ids: string[]) {
  const emails = await prisma.email.findMany({
    where: { id: { in: ids }, isDeleted: false },
    select: { id: true, accountId: true, subject: true, fromAddress: true },
  })
  if (emails.length !== ids.length) {
    throw createHttpError(404, '部分邮件不存在', 'EMAIL_NOT_FOUND')
  }
  const accountIds = [...new Set(emails.map((email) => email.accountId))]
  if (accountIds.length !== 1) {
    throw createHttpError(400, 'Agent 批量操作一次只能处理同一个邮箱账号下的邮件', 'AGENT_BATCH_SINGLE_ACCOUNT_REQUIRED')
  }
  return { accountId: accountIds[0], emails }
}

export async function assertConfirmedAgentBatchMessagesLocal(operationId: string | null | undefined, agent: AgentIdentity, accountId: string, ids: string[], action: ReturnType<typeof normalizeBatchEmailAction>) {
  if (!operationId) return false
  const operation = await prisma.agentOperation.findUnique({ where: { id: operationId } })
  const payload = parseAgentBatchPayload(operation?.payloadJson)
  if (!operation || operation.agentAppId !== agent.id || operation.type !== 'batch_messages' || operation.accountId !== accountId || payload.action !== action || !sameIds(payload.ids, ids)) {
    throw createHttpError(403, '批量操作确认不匹配', 'AGENT_BATCH_CONFIRMATION_MISMATCH')
  }
  await assertConfirmedAgentOperationStatusLocal(operation, 'batch')
  return true
}

export async function createAgentBatchMessagesOperationLocal(ctx: Koa.Context, agent: AgentIdentity, accountId: string, emails: Array<{ id: string, subject: string, fromAddress: string }>, action: ReturnType<typeof normalizeBatchEmailAction>) {
  const operation = await prisma.agentOperation.create({
    data: {
      agentAppId: agent.id,
      type: 'batch_messages',
      status: 'pending',
      accountId,
      targetType: 'email',
      targetId: null,
      payloadJson: JSON.stringify({ ids: emails.map((email) => email.id), action, source: 'agent-api' }),
      summaryJson: JSON.stringify({
        agentName: agent.name,
        accountId,
        action,
        count: emails.length,
        samples: emails.slice(0, 10).map((email) => ({ id: email.id, subject: email.subject, fromAddress: email.fromAddress })),
        risks: ['Agent 将批量修改邮件状态；请确认操作范围和动作类型。'],
      }),
      riskLevel: action === 'delete' ? 'high' : 'medium',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'agent.messages.batch.pending',
    targetType: 'agentOperation',
    targetId: operation.id,
    accountId,
    metadata: { action, count: emails.length },
  })
  return serializeAgentOperation(operation)
}
