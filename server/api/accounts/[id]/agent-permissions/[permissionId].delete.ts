import { requireAdmin } from '../../../../utils/auth'
import { auditSuccess } from '../../../../utils/audit'
import { prisma } from '../../../../utils/prisma'
import { createApiError } from '../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const accountId = getRouterParam(event, 'id')
  const permissionId = getRouterParam(event, 'permissionId')
  if (!accountId || !permissionId) {
    throw createApiError(400, 'AGENT_PERMISSION_ID_REQUIRED', 'Agent 授权 ID 不能为空')
  }

  const permission = await prisma.agentMailboxPermission.findFirst({
    where: { id: permissionId, accountId },
    include: { agentApp: { select: { id: true, name: true } } },
  })

  if (!permission) {
    throw createApiError(404, 'AGENT_PERMISSION_NOT_FOUND', 'Agent 邮箱授权不存在')
  }

  await prisma.agentMailboxPermission.delete({ where: { id: permission.id } })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.account.agent_permission.revoke',
    targetType: 'agentMailboxPermission',
    targetId: permission.id,
    accountId,
    metadata: {
      agentAppId: permission.agentApp.id,
      agentName: permission.agentApp.name,
      canRead: permission.canRead,
      canWrite: permission.canWrite,
      canSend: permission.canSend,
      canDelete: permission.canDelete,
      canDownloadAttachments: permission.canDownloadAttachments,
      isDefaultSender: permission.isDefaultSender,
      grantedAt: permission.createdAt.toISOString(),
    },
  })

  return { ok: true }
})
