import { auditAgentSuccess, requireAgentEmailPermission } from '../../../utils/agent-auth'
import { assertConfirmedDeleteMessage, createDeleteMessageOperation } from '../../../utils/agent-delete-confirmation'
import { mapEmailRecord } from '../../../utils/mail'
import { prisma } from '../../../utils/prisma'
import { syncRemoteEmailState } from '../../../utils/real-mail'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { agent, accountId } = await requireAgentEmailPermission(event, id, 'canDelete')
  const existing = await prisma.email.findUnique({
    where: { id },
    select: { id: true, accountId: true, subject: true, fromAddress: true, isDeleted: true },
  })
  if (!existing || existing.isDeleted) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const query = getQuery(event)
  const operationId = typeof query.operationId === 'string' ? query.operationId : null
  const confirmed = await assertConfirmedDeleteMessage(operationId, agent, existing)
  if (!confirmed) {
    const operation = await createDeleteMessageOperation(event, agent, existing, 'agent-api')
    return {
      ok: false,
      requiresConfirmation: true,
      operation,
    }
  }

  const updated = await prisma.email.update({
    where: { id },
    data: { isDeleted: true, isNew: false },
    include: {
      account: {
        select: { id: true, email: true, provider: true, displayName: true },
      },
    },
  })
  const remoteSync = await syncRemoteEmailState(id, { isDeleted: true })

  await auditAgentSuccess(event, agent, {
    action: 'agent.message.delete',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { remoteSync },
  })

  return {
    message: {
      ...mapEmailRecord(updated),
      bodyHtml: undefined,
      bodyText: undefined,
      account: updated.account,
      untrustedContent: true,
    },
    remoteSync,
  }
})
