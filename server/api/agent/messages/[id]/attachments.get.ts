import { auditAgentSuccess, requireAgentEmailPermission } from '../../../../utils/agent-auth'
import { prisma } from '../../../../utils/prisma'
import { createApiError } from '../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'EMAIL_ID_REQUIRED', '邮件 ID 不能为空')
  }

  const { agent, accountId } = await requireAgentEmailPermission(event, id, 'canRead')
  const email = await prisma.email.findUnique({
    where: { id },
    select: {
      id: true,
      isDeleted: true,
      attachments: {
        select: {
          id: true,
          filename: true,
          contentType: true,
          size: true,
          disposition: true,
          content: true,
          scanStatus: true,
          scanVerdict: true,
          scanDetail: true,
          pdfPageCount: true,
          previewStatus: true,
          previewError: true,
        },
      },
    },
  })

  if (!email || email.isDeleted) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  await auditAgentSuccess(event, agent, {
    action: 'agent.attachments.list',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { count: email.attachments.length },
  })

  return {
    attachments: email.attachments.map(({ content: _content, ...attachment }) => ({
      ...attachment,
      downloadable: Boolean(_content) && attachment.scanStatus !== 'infected',
    })),
  }
})
