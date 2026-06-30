import { generateAgentApiKey } from '../../../utils/agent-auth'
import { normalizeAgentDefaultSender } from '../../../utils/agent-device-auth'
import { requireAdmin } from '../../../utils/auth'
import { auditSuccess } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const payload = normalizeAgentPayload(await readBody(event))
  const apiKey = generateAgentApiKey()

  const agent = await prisma.agentApp.create({
    data: {
      name: payload.name,
      description: payload.description,
      status: payload.status,
      callbackUrl: payload.callbackUrl,
      requireWriteConfirmation: payload.requireWriteConfirmation,
      allowWriteWithoutConfirmation: payload.allowWriteWithoutConfirmation,
      createdByUserId: admin.id,
      credentials: {
        create: {
          name: payload.credentialName || '默认密钥',
          tokenHash: apiKey.hash,
          expiresAt: payload.expiresAt,
        },
      },
      permissions: {
        create: payload.permissions,
      },
    },
    include: {
      credentials: {
        select: {
          id: true,
          name: true,
          status: true,
          expiresAt: true,
          createdAt: true,
        },
      },
      permissions: true,
    },
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin.agent.create',
    targetType: 'agentApp',
    targetId: agent.id,
    metadata: {
      permissionsCount: agent.permissions.length,
      credentialId: agent.credentials[0]?.id,
    },
  })

  return { agent, apiKey: apiKey.raw }
})

function normalizeAgentPayload(body: Record<string, unknown>) {
  const name = normalizeRequiredString(body?.name, 'Agent 名称')
  return {
    name,
    description: normalizeOptionalString(body?.description, 1000),
    status: normalizeEnum(body?.status, ['active', 'disabled'], 'active'),
    callbackUrl: normalizeOptionalString(body?.callbackUrl, 500),
    credentialName: normalizeOptionalString(body?.credentialName, 120),
    expiresAt: normalizeDate(body?.expiresAt),
    requireWriteConfirmation: body?.requireWriteConfirmation !== false,
    allowWriteWithoutConfirmation: body?.allowWriteWithoutConfirmation === true,
    permissions: normalizeAgentDefaultSender(normalizePermissions(body?.permissions)),
  }
}

function normalizePermissions(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    if (!item || typeof item !== 'object') {
      throw createApiError(400, 'AGENT_PERMISSION_INVALID', 'Agent 权限格式不正确')
    }
    const permission = item as Record<string, unknown>
    return {
      accountId: normalizeRequiredString(permission.accountId, '邮箱账号'),
      canRead: permission.canRead !== false,
      canWrite: permission.canWrite === true,
      canSend: permission.canSend === true,
      canDelete: permission.canDelete === true,
      canDownloadAttachments: permission.canDownloadAttachments === true,
      isDefaultSender: permission.isDefaultSender === true,
    }
  })
}

function normalizeRequiredString(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw createApiError(400, 'FIELD_REQUIRED', `${label}不能为空`, { field: label })
  }
  return value.trim()
}

function normalizeOptionalString(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim().slice(0, max)
}

function normalizeEnum(value: unknown, allowed: string[], fallback: string) {
  return typeof value === 'string' && allowed.includes(value) ? value : fallback
}

function normalizeDate(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw createApiError(400, 'AGENT_CREDENTIAL_EXPIRES_AT_INVALID', '过期时间格式不正确')
  }
  return date
}
