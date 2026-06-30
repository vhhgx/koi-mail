import { requireAdmin } from '../../../../../utils/auth'
import { auditSuccess } from '../../../../../utils/audit'
import { prisma } from '../../../../../utils/prisma'
import { createApiError } from '../../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  const credentialId = getRouterParam(event, 'credentialId')
  if (!id || !credentialId) {
    throw createApiError(400, 'AGENT_CREDENTIAL_ID_REQUIRED', 'Agent 密钥 ID 不能为空')
  }

  const credential = await prisma.agentCredential.findFirst({
    where: { id: credentialId, agentAppId: id },
    include: {
      agentApp: { select: { id: true, name: true } },
    },
  })
  if (!credential) {
    throw createApiError(404, 'AGENT_CREDENTIAL_NOT_FOUND', 'Agent 密钥不存在')
  }

  await prisma.agentCredential.update({
    where: { id: credential.id },
    data: {
      status: 'revoked',
      revokedAt: new Date(),
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.agent.credential.revoke',
    targetType: 'agentCredential',
    targetId: credential.id,
    metadata: {
      agentAppId: credential.agentApp.id,
      agentName: credential.agentApp.name,
      credentialName: credential.name,
      credentialType: credential.type,
      deviceName: credential.deviceName,
      previousStatus: credential.status,
    },
  })

  return { ok: true }
})
