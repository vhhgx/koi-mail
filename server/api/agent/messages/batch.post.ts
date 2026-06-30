import { assertAgentAccountPermission, auditAgentSuccess, requireAgent } from '../../../utils/agent-auth'
import {
  assertConfirmedBatchMessages,
  createBatchMessagesOperation,
  markBatchMessagesOperationExecuted,
} from '../../../utils/agent-batch-confirmation'
import { applyBatchEmailOperation, normalizeBatchEmailAction, normalizeBatchEmailIds } from '../../../utils/email-batch'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const body = await readBody(event)
  const ids = normalizeBatchEmailIds(body?.ids)
  const action = normalizeBatchEmailAction(body?.action)
  const operationId = typeof body?.operationId === 'string' ? body.operationId : null
  const { accountId, emails } = await loadBatchEmails(ids)

  await assertAgentAccountPermission(event, agent, accountId, 'canWrite')
  if (action === 'delete') {
    await assertAgentAccountPermission(event, agent, accountId, 'canDelete')
  }

  const confirmed = await assertConfirmedBatchMessages(operationId, agent, accountId, ids, action)
  if (!confirmed) {
    const operation = await createBatchMessagesOperation(event, agent, accountId, emails, action, 'agent-api')
    return {
      ok: false,
      requiresConfirmation: true,
      operation,
    }
  }

  const response = await applyBatchEmailOperation(ids, action)
  await markBatchMessagesOperationExecuted(operationId)
  await auditAgentSuccess(event, agent, {
    action: 'agent.messages.batch',
    targetType: 'email',
    accountId,
    metadata: {
      action,
      requestedCount: ids.length,
      successCount: response.successCount,
      failureCount: response.failureCount,
    },
  })

  return response
})

async function loadBatchEmails(ids: string[]) {
  const emails = await prisma.email.findMany({
    where: {
      id: { in: ids },
      isDeleted: false,
    },
    select: {
      id: true,
      accountId: true,
      subject: true,
      fromAddress: true,
    },
  })
  if (emails.length !== ids.length) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '部分邮件不存在')
  }

  const accountIds = [...new Set(emails.map((email) => email.accountId))]
  if (accountIds.length !== 1) {
    throw createApiError(400, 'AGENT_BATCH_SINGLE_ACCOUNT_REQUIRED', 'Agent 批量操作一次只能处理同一个邮箱账号下的邮件')
  }

  return {
    accountId: accountIds[0],
    emails,
  }
}
