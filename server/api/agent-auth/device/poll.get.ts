import {
  assertDevicePollRateLimit,
  hashDeviceCode,
  tokenFromDeviceCodeHash,
} from '../../../utils/agent-device-auth'
import { auditFailure } from '../../../utils/audit'
import { prisma } from '../../../utils/prisma'
import { createApiError } from '../../../utils/route-errors'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const deviceCode = typeof query.deviceCode === 'string' ? query.deviceCode : ''
  if (!deviceCode) {
    throw createApiError(400, 'AGENT_DEVICE_CODE_REQUIRED', 'deviceCode 不能为空')
  }

  const deviceCodeHash = hashDeviceCode(deviceCode)
  assertDevicePollRateLimit(deviceCodeHash, getRequestIp(event))
  const authorization = await prisma.agentDeviceAuthorization.findUnique({
    where: { deviceCodeHash },
    include: {
      agentApp: {
        include: {
          permissions: {
            include: {
              account: { select: { id: true, email: true, provider: true, displayName: true } },
            },
          },
        },
      },
    },
  })

  if (!authorization) {
    throw createApiError(404, 'AGENT_DEVICE_AUTH_NOT_FOUND', '授权请求不存在')
  }

  if (authorization.status === 'pending' && authorization.expiresAt <= new Date()) {
    await prisma.agentDeviceAuthorization.update({
      where: { id: authorization.id },
      data: { status: 'expired' },
    }).catch(() => undefined)
    await auditFailure(event, {
      actorType: 'system',
      action: 'agent.device_authorization.expired',
      targetType: 'agentDeviceAuthorization',
      targetId: authorization.id,
      errorSummary: 'CLI 设备授权请求已过期',
    })
    return { status: 'expired' }
  }

  if (authorization.status === 'approved') {
    return {
      status: 'approved',
      token: tokenFromDeviceCodeHash(deviceCodeHash),
      mode: authorization.requestedMode,
      previousCredentialId: authorization.previousCredentialId,
      agent: authorization.agentApp
        ? {
            id: authorization.agentApp.id,
            name: authorization.agentApp.name,
            credentialId: authorization.credentialId,
            mailboxes: authorization.agentApp.permissions.map((permission) => ({
              accountId: permission.accountId,
              email: permission.account.email,
              provider: permission.account.provider,
              displayName: permission.account.displayName,
              canRead: permission.canRead,
              canWrite: permission.canWrite,
              canSend: permission.canSend,
              canDelete: permission.canDelete,
              canDownloadAttachments: permission.canDownloadAttachments,
              isDefaultSender: permission.isDefaultSender,
            })),
          }
        : null,
    }
  }

  return {
    status: authorization.status,
    mode: authorization.requestedMode,
    previousCredentialId: authorization.previousCredentialId,
  }
})

function getRequestIp(event: Parameters<typeof getHeader>[0]) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
