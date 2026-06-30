import { generateAgentApiKey } from '../../../../utils/agent-auth'
import { requireAdmin } from '../../../../utils/auth'
import { auditSuccess } from '../../../../utils/audit'
import { prisma } from '../../../../utils/prisma'
import { createApiError } from '../../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createApiError(400, 'AGENT_ID_REQUIRED', 'Agent ID 不能为空')
  }

  const body = await readBody(event)
  const apiKey = generateAgentApiKey()
  const credential = await prisma.agentCredential.create({
    data: {
      agentAppId: id,
      name: typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : '新密钥',
      tokenHash: apiKey.hash,
      expiresAt: normalizeDate(body?.expiresAt),
    },
    select: {
      id: true,
      name: true,
      status: true,
      expiresAt: true,
      createdAt: true,
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.agent.credential.create',
    targetType: 'agentCredential',
    targetId: credential.id,
    metadata: { agentAppId: id },
  })

  return { credential, apiKey: apiKey.raw }
})

function normalizeDate(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw createApiError(400, 'AGENT_CREDENTIAL_EXPIRES_AT_INVALID', '过期时间格式不正确')
  }
  return date
}
