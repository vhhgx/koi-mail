import { requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { normalizeAgentDefaultSender } from '../../../utils/agent-device-auth'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'AGENT_ID_REQUIRED', 'Agent ID 不能为空')
  }

  const body = await readBody(event)
  const data = normalizeAgentPatch(body)
  const permissions = Array.isArray(body?.permissions) ? normalizeAgentDefaultSender(normalizePermissions(body.permissions)) : null

  await prisma.$transaction(async (tx) => {
    await tx.agentApp.update({
      where: { id },
      data,
    })
    if (permissions) {
      await tx.agentMailboxPermission.deleteMany({ where: { agentAppId: id } })
      if (permissions.length) {
        await tx.agentMailboxPermission.createMany({
          data: permissions.map((permission) => ({ agentAppId: id, ...permission })),
        })
      }
    }
  })

  const agent = await prisma.agentApp.findUniqueOrThrow({
    where: { id },
    include: {
      credentials: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          status: true,
          expiresAt: true,
          lastUsedAt: true,
          lastUsedIp: true,
          createdAt: true,
          revokedAt: true,
        },
      },
      permissions: {
        include: {
          account: {
            select: { id: true, email: true, provider: true, displayName: true },
          },
        },
      },
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.agent.update',
    targetType: 'agentApp',
    targetId: id,
    metadata: {
      fields: Object.keys(data),
      permissionsUpdated: Boolean(permissions),
      permissionsCount: agent.permissions.length,
    },
  })

  return { agent }
})

function normalizeAgentPatch(body: Record<string, unknown>) {
  return {
    ...(typeof body?.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
    ...(typeof body?.description === 'string' ? { description: body.description.trim() || null } : {}),
    ...(body?.status === 'active' || body?.status === 'disabled' ? { status: body.status } : {}),
    ...(typeof body?.callbackUrl === 'string' ? { callbackUrl: body.callbackUrl.trim() || null } : {}),
    ...(typeof body?.requireWriteConfirmation === 'boolean' ? { requireWriteConfirmation: body.requireWriteConfirmation } : {}),
    ...(typeof body?.allowWriteWithoutConfirmation === 'boolean' ? { allowWriteWithoutConfirmation: body.allowWriteWithoutConfirmation } : {}),
  }
}

function normalizePermissions(value: unknown[]) {
  return value.map((item) => {
    if (!item || typeof item !== 'object') {
      throw createApiError(400, 'AGENT_PERMISSION_INVALID', 'Agent 权限格式不正确')
    }
    const permission = item as Record<string, unknown>
    if (typeof permission.accountId !== 'string' || !permission.accountId.trim()) {
      throw createApiError(400, 'ACCOUNT_ID_REQUIRED', '邮箱账号不能为空')
    }
    return {
      accountId: permission.accountId.trim(),
      canRead: permission.canRead !== false,
      canWrite: permission.canWrite === true,
      canSend: permission.canSend === true,
      canDelete: permission.canDelete === true,
      canDownloadAttachments: permission.canDownloadAttachments === true,
      isDefaultSender: permission.isDefaultSender === true,
    }
  })
}
