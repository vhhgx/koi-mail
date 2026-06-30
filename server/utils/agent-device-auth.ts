import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { hashAgentToken } from './agent-auth'
import { getAuthorizedAccountIds, type AuthUser } from './auth'
import { auditFailure, auditSuccess } from './audit'
import { prisma } from './prisma'
import { createApiError } from './route-errors'
import { getCachedSystemSettings } from './system-settings'

export type DevicePermissionInput = {
  accountId: string
  canRead?: boolean
  canWrite?: boolean
  canSend?: boolean
  canDelete?: boolean
  canDownloadAttachments?: boolean
  isDefaultSender?: boolean
}

const DEVICE_CODE_BYTES = 32
const USER_CODE_BYTES = 5
const DEVICE_AUTH_TTL_MS = 10 * 60 * 1000
const POLL_INTERVAL_SECONDS = 3
const POLL_WINDOW_MS = 60 * 1000
const POLL_MAX_PER_WINDOW = 30

const globalForDeviceAuth = globalThis as unknown as {
  agentDevicePollBuckets?: Map<string, { count: number, resetAt: number }>
}

const agentDevicePollBuckets = globalForDeviceAuth.agentDevicePollBuckets ?? new Map<string, { count: number, resetAt: number }>()
globalForDeviceAuth.agentDevicePollBuckets = agentDevicePollBuckets

export function createAgentDeviceCodes() {
  const deviceCode = randomBytes(DEVICE_CODE_BYTES).toString('base64url')
  const userCode = formatUserCode(randomBytes(USER_CODE_BYTES).toString('base64url').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8))
  return {
    deviceCode,
    userCode,
    deviceCodeHash: hashDeviceCode(deviceCode),
    userCodeHash: hashUserCode(userCode),
    agentToken: tokenFromDeviceCode(deviceCode),
  }
}

export function hashDeviceCode(deviceCode: string) {
  return createHash('sha256').update(`device:${deviceCode}`).digest('hex')
}

export function hashUserCode(userCode: string) {
  return createHash('sha256').update(`user:${normalizeUserCode(userCode)}`).digest('hex')
}

export function tokenFromDeviceCode(deviceCode: string) {
  return tokenFromDeviceCodeHash(hashDeviceCode(deviceCode))
}

export function tokenFromDeviceCodeHash(deviceCodeHash: string) {
  return `lm_${deviceCodeHash}`
}

export function normalizeUserCode(value: string) {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

export function deviceAuthorizationExpiresAt() {
  return new Date(Date.now() + DEVICE_AUTH_TTL_MS)
}

export function devicePollIntervalSeconds() {
  return POLL_INTERVAL_SECONDS
}

export function assertDevicePollRateLimit(deviceCodeHash: string, ip: string | null) {
  const key = `${deviceCodeHash}:${ip || 'unknown'}`
  const now = Date.now()
  const current = agentDevicePollBuckets.get(key)
  const bucket = current && current.resetAt > now
    ? current
    : { count: 0, resetAt: now + POLL_WINDOW_MS }

  bucket.count += 1
  agentDevicePollBuckets.set(key, bucket)

  if (bucket.count > POLL_MAX_PER_WINDOW) {
    throw createApiError(429, 'AGENT_DEVICE_POLL_RATE_LIMITED', '设备授权轮询过于频繁', {
      retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000),
    })
  }
}

export async function normalizeDevicePermissions(user: AuthUser, value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const permissions = value.map((item) => {
    if (!item || typeof item !== 'object') {
      throw createApiError(400, 'AGENT_PERMISSION_INVALID', 'Agent 权限格式不正确')
    }
    const permission = item as Record<string, unknown>
    const accountId = normalizeRequiredString(permission.accountId, '邮箱账号')
    return {
      accountId,
      canRead: permission.canRead === true,
      canWrite: permission.canWrite === true,
      canSend: permission.canSend === true,
      canDelete: permission.canDelete === true,
      canDownloadAttachments: permission.canDownloadAttachments === true,
      isDefaultSender: permission.isDefaultSender === true,
    }
  })

  if (user.role === 'admin') {
    return permissions
  }

  const settings = getCachedSystemSettings()
  const [readable, writable, sendable] = await Promise.all([
    getAuthorizedAccountIds(user, 'canRead'),
    getAuthorizedAccountIds(user, 'canWrite'),
    getAuthorizedAccountIds(user, 'canSend'),
  ])
  const readableSet = new Set(readable ?? [])
  const writableSet = new Set(writable ?? [])
  const sendableSet = settings.allowUserSend ? new Set(sendable ?? []) : new Set<string>()

  return permissions.map((permission) => {
    if (!readableSet.has(permission.accountId)) {
      throw createApiError(403, 'AGENT_PERMISSION_EXCEEDS_USER', '不能授权自己无权访问的邮箱', { accountId: permission.accountId })
    }
    if (permission.canWrite && !writableSet.has(permission.accountId)) {
      throw createApiError(403, 'AGENT_PERMISSION_EXCEEDS_USER', '不能授权超过自身读写权限的能力', { accountId: permission.accountId, permission: 'canWrite' })
    }
    if (permission.canSend && !sendableSet.has(permission.accountId)) {
      throw createApiError(403, settings.allowUserSend ? 'AGENT_PERMISSION_EXCEEDS_USER' : 'USER_SEND_DISABLED', settings.allowUserSend ? '不能授权超过自身发信权限的能力' : '普通用户发信已被系统设置关闭，不能授权 Agent 发信', { accountId: permission.accountId, permission: 'canSend' })
    }

    return {
      ...permission,
      canDelete: false,
      canDownloadAttachments: permission.canDownloadAttachments && readableSet.has(permission.accountId),
    }
  })
}

export function normalizeAgentDefaultSender<T extends { accountId: string, canSend: boolean, isDefaultSender?: boolean }>(permissions: T[]) {
  const sendable = permissions.filter((permission) => permission.canSend)
  const requestedDefault = permissions.filter((permission) => permission.isDefaultSender && permission.canSend)

  return permissions.map((permission) => ({
    ...permission,
    isDefaultSender: requestedDefault.length === 1
      ? requestedDefault[0].accountId === permission.accountId
      : sendable.length === 1 && sendable[0].accountId === permission.accountId,
  }))
}

export async function approveDeviceAuthorization(event: H3Event, user: AuthUser, input: {
  userCode: string
  agentName?: string | null
  mailboxPermissions: DevicePermissionInput[]
}) {
  const userCodeHash = hashUserCode(input.userCode)
  const authorization = await prisma.agentDeviceAuthorization.findUnique({ where: { userCodeHash } })

  if (!authorization || authorization.status !== 'pending') {
    await auditDeviceAuthorizationFailure(event, user, authorization?.id ?? null, 'agent.device_authorization.confirm.failure', '授权请求不存在或已过期')
    throw createApiError(404, 'AGENT_DEVICE_AUTH_NOT_FOUND', '授权请求不存在或已过期')
  }

  if (authorization.expiresAt <= new Date()) {
    await prisma.agentDeviceAuthorization.update({
      where: { id: authorization.id },
      data: { status: 'expired' },
    }).catch(() => undefined)
    await auditDeviceAuthorizationFailure(event, user, authorization.id, 'agent.device_authorization.expired', '授权请求已过期')
    throw createApiError(404, 'AGENT_DEVICE_AUTH_NOT_FOUND', '授权请求不存在或已过期')
  }

  const permissions = normalizeAgentDefaultSender(await normalizeDevicePermissions(user, input.mailboxPermissions).catch(async (error) => {
    await auditDeviceAuthorizationFailure(event, user, authorization.id, 'agent.device_authorization.confirm.failure', errorSummary(error))
    throw error
  }))
  const agentName = normalizeOptionalString(input.agentName, 120) || authorization.requestedAgentName
  const agentToken = tokenFromDeviceCodeHash(authorization.deviceCodeHash)
  const previousCredential = authorization.requestedMode === 'reauthorize' && authorization.previousCredentialId
    ? await prisma.agentCredential.findUnique({
        where: { id: authorization.previousCredentialId },
        include: { agentApp: { select: { id: true, name: true, createdByUserId: true } } },
      })
    : null

  if (authorization.requestedMode === 'reauthorize' && authorization.previousCredentialId) {
    if (!previousCredential) {
      await auditDeviceAuthorizationFailure(event, user, authorization.id, 'agent.device_authorization.confirm.failure', '原 Credential 不存在，无法重新授权')
      throw createApiError(404, 'AGENT_PREVIOUS_CREDENTIAL_NOT_FOUND', '原 Credential 不存在，无法重新授权')
    }
    if (user.role !== 'admin' && previousCredential.agentApp.createdByUserId !== user.id) {
      await auditDeviceAuthorizationFailure(event, user, authorization.id, 'agent.device_authorization.confirm.failure', '不能重新授权不属于自己的 Agent Credential')
      throw createApiError(403, 'AGENT_PREVIOUS_CREDENTIAL_FORBIDDEN', '不能重新授权不属于自己的 Agent Credential')
    }
  }

  let createdAgentId: string | null = null
  let createdCredentialId: string | null = null
  let previousCredentialRevoked = false

  await prisma.$transaction(async (tx) => {
    const agent = await tx.agentApp.create({
      data: {
        name: agentName,
        description: `CLI 设备授权：${authorization.requestedDeviceName || '未命名设备'}`,
        status: 'active',
        requireWriteConfirmation: true,
        allowWriteWithoutConfirmation: false,
        createdByUserId: user.id,
        credentials: {
          create: {
            name: authorization.requestedDeviceName || 'CLI 设备',
            type: 'cli_device',
            deviceName: authorization.requestedDeviceName,
            tokenHash: hashAgentToken(agentToken),
          },
        },
        permissions: {
          create: permissions.filter((permission) => permission.canRead || permission.canWrite || permission.canSend || permission.canDelete || permission.canDownloadAttachments),
        },
      },
      include: { credentials: true },
    })
    createdAgentId = agent.id
    createdCredentialId = agent.credentials[0]?.id ?? null

    if (previousCredential && previousCredential.status === 'active') {
      await tx.agentCredential.update({
        where: { id: previousCredential.id },
        data: {
          status: 'revoked',
          revokedAt: new Date(),
        },
      })
      previousCredentialRevoked = true
    }

    await tx.agentDeviceAuthorization.update({
      where: { id: authorization.id },
      data: {
        status: 'approved',
        confirmedByUserId: user.id,
        agentAppId: agent.id,
        credentialId: agent.credentials[0]?.id ?? null,
        permissionsJson: JSON.stringify(permissions),
        confirmedAt: new Date(),
      },
    })
  })

  await auditSuccess(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'agent.device_authorization.confirm',
    targetType: 'agentDeviceAuthorization',
    targetId: authorization.id,
    metadata: {
      mode: authorization.requestedMode,
      agentName,
      agentAppId: createdAgentId,
      credentialId: createdCredentialId,
      permissionCount: permissions.length,
      previousCredentialId: authorization.previousCredentialId,
      previousCredentialAgentAppId: previousCredential?.agentAppId,
      previousCredentialStatus: previousCredential?.status,
      previousCredentialRevoked,
    },
  })

  if (previousCredential) {
    await auditSuccess(event, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: previousCredentialRevoked
        ? 'agent.device_authorization.reauthorize.revoke_previous'
        : 'agent.device_authorization.reauthorize.previous_already_inactive',
      targetType: 'agentCredential',
      targetId: previousCredential.id,
      metadata: {
        authorizationId: authorization.id,
        previousAgentAppId: previousCredential.agentAppId,
        previousAgentName: previousCredential.agentApp.name,
        previousStatus: previousCredential.status,
        newAgentAppId: createdAgentId,
        newCredentialId: createdCredentialId,
      },
    })
  }
}

async function auditDeviceAuthorizationFailure(
  event: H3Event,
  user: AuthUser,
  authorizationId: string | null,
  action: string,
  summary: string,
) {
  await auditFailure(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action,
    targetType: 'agentDeviceAuthorization',
    targetId: authorizationId,
    errorSummary: summary,
  })
}

export async function denyDeviceAuthorization(event: H3Event, user: AuthUser, userCode: string) {
  const userCodeHash = hashUserCode(userCode)
  const authorization = await prisma.agentDeviceAuthorization.findUnique({ where: { userCodeHash } })
  if (!authorization || authorization.status !== 'pending') {
    throw createApiError(404, 'AGENT_DEVICE_AUTH_NOT_FOUND', '授权请求不存在或已处理')
  }

  await prisma.agentDeviceAuthorization.update({
    where: { id: authorization.id },
    data: {
      status: 'denied',
      confirmedByUserId: user.id,
      deniedAt: new Date(),
    },
  })
  await auditFailure(event, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'agent.device_authorization.denied',
    targetType: 'agentDeviceAuthorization',
    targetId: authorization.id,
    errorSummary: '用户拒绝 CLI 授权',
  })
}

function formatUserCode(value: string) {
  const normalized = value.padEnd(8, 'X').slice(0, 8)
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`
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

function errorSummary(error: unknown) {
  if (error && typeof error === 'object' && 'statusMessage' in error && typeof error.statusMessage === 'string') {
    return error.statusMessage
  }
  if (error instanceof Error) return error.message
  return '授权失败'
}
