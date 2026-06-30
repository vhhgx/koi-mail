import { hashUserCode } from '../../../utils/agent-device-auth'
import { auditFailure } from '../../../utils/audit'
import { getAuthorizedAccountIds, requireUser } from '../../../utils/auth'
import { prisma } from '../../../utils/prisma'
import { serializeAgentAccount } from '../../../utils/real-mail'
import { createApiError } from '../../../utils/route-errors'
import { getCachedSystemSettings } from '../../../utils/system-settings'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const userCode = typeof query.userCode === 'string' ? query.userCode : ''
  if (!userCode) {
    throw createApiError(400, 'AGENT_USER_CODE_REQUIRED', 'userCode 不能为空')
  }

  const authorization = await prisma.agentDeviceAuthorization.findUnique({
    where: { userCodeHash: hashUserCode(userCode) },
  })

  if (!authorization) {
    throw createApiError(404, 'AGENT_DEVICE_AUTH_NOT_FOUND', '授权请求不存在')
  }

  if (authorization.status === 'pending' && authorization.expiresAt <= new Date()) {
    const updated = await prisma.agentDeviceAuthorization.updateMany({
      where: { id: authorization.id, status: 'pending' },
      data: { status: 'expired' },
    }).catch(() => ({ count: 0 }))
    if (updated.count > 0) {
      await auditFailure(event, {
        actorType: 'user',
        actorId: user.id,
        actorEmail: user.email,
        action: 'agent.device_authorization.expired',
        targetType: 'agentDeviceAuthorization',
        targetId: authorization.id,
        errorSummary: '用户打开授权页时授权请求已过期',
      })
    }
    return {
      status: 'expired',
      request: serializeAuthorization(authorization),
      accounts: [],
    }
  }

  const accounts = authorization.status === 'pending'
    ? await getAuthorizableAccounts(user)
    : []

  return {
    status: authorization.status,
    request: serializeAuthorization(authorization),
    accounts,
  }
})

function serializeAuthorization(authorization: {
  id: string
  requestedMode: string
  requestedAgentName: string
  requestedDeviceName: string | null
  previousCredentialId: string | null
  requestedByIp: string | null
  requestedUserAgent: string | null
  expiresAt: Date
  createdAt: Date
}) {
  return {
    id: authorization.id,
    requestedMode: authorization.requestedMode,
    requestedAgentName: authorization.requestedAgentName,
    requestedDeviceName: authorization.requestedDeviceName,
    previousCredentialId: authorization.previousCredentialId,
    requestedByIp: authorization.requestedByIp,
    requestedUserAgent: authorization.requestedUserAgent,
    expiresAt: authorization.expiresAt.toISOString(),
    createdAt: authorization.createdAt.toISOString(),
  }
}

async function getAuthorizableAccounts(user: Awaited<ReturnType<typeof requireUser>>) {
  const settings = getCachedSystemSettings()
  const [readable, writable, sendable] = await Promise.all([
    getAuthorizedAccountIds(user, 'canRead'),
    getAuthorizedAccountIds(user, 'canWrite'),
    getAuthorizedAccountIds(user, 'canSend'),
  ])

  const accounts = await prisma.account.findMany({
    where: readable ? { id: { in: readable } } : {},
    orderBy: { createdAt: 'asc' },
  })

  const writableSet = new Set(writable ?? accounts.map((account) => account.id))
  const sendableSet = settings.allowUserSend ? new Set(sendable ?? accounts.map((account) => account.id)) : new Set<string>()

  return accounts.map((account) => ({
    ...serializeAgentAccount(account),
    availablePermissions: {
      canRead: true,
      canWrite: user.role === 'admin' || writableSet.has(account.id),
      canSend: user.role === 'admin' || sendableSet.has(account.id),
      canDelete: user.role === 'admin',
      canDownloadAttachments: true,
    },
    defaultPermissions: {
      canRead: true,
      canWrite: false,
      canSend: false,
      canDelete: false,
      canDownloadAttachments: false,
    },
  }))
}
