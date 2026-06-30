import { auditAgentSuccess, requireAgentEmailPermission } from '../../../utils/agent-auth'
import { deserializeLabels, mapEmailRecord } from '../../../utils/mail'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { agent, accountId } = await requireAgentEmailPermission(event, id, 'canRead')
  const email = await prisma.email.findUnique({
    where: { id },
    include: {
      attachments: {
        select: {
          id: true,
          filename: true,
          contentType: true,
          size: true,
          disposition: true,
        },
      },
      account: {
        select: { id: true, email: true, provider: true, displayName: true },
      },
    },
  })

  if (!email || email.isDeleted) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  await auditAgentSuccess(event, agent, {
    action: 'agent.message.read',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { hasAttachment: email.hasAttachment },
  })

  return {
    message: {
      ...mapEmailRecord(email),
      labels: deserializeLabels(email.labelsJson),
      bodyHtml: undefined,
      bodyText: email.bodyText ?? email.snippet ?? '',
      account: email.account,
      attachments: email.attachments,
      untrustedContent: true,
      htmlOmitted: true,
    },
  }
})
