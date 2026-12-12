import type Koa from 'koa'
import { assertAgentManagementAccess } from './management-service.js'
import { assertMailboxAccess, getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { createHttpError, getUnknownErrorMessage } from '../../shared/errors.js'
import { getSystemSettingsLocal } from '../../shared/settings.js'
import { hashAgentTokenLocal } from './auth.js'
import { hashAgentUserCodeLocal, issueAgentDeviceTokenLocal } from './device-codes.js'
import { normalizeAgentDefaultSenderLocal } from './validation.js'
import { normalizeOptionalPlainText, normalizeRequiredPlainText } from '../../shared/request.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { serializeAccount } from '../../../../../server/utils/real-mail.js'
import { type AuthUser } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function serializeAgentDeviceAuthorization(authorization: {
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

export async function getAgentAuthorizableAccountsLocal(user: AuthUser) {
  const [readable, writable, sendable] = await Promise.all([
    getAuthorizedAccountIds(user, 'canRead'),
    getAuthorizedAccountIds(user, 'canWrite'),
    getAuthorizedAccountIds(user, 'canSend'),
  ])

  const accounts = await prisma.account.findMany({
    where: readable ? { id: { in: readable } } : {},
    orderBy: { createdAt: 'asc' },
  })

  const writableSet = new Set(writable)
  const sendableSet = new Set(sendable)

  return accounts.filter(account => !account.ownerUserId || account.ownerUserId === user.id).map((account) => ({
    ...serializeAccount(account),
    availablePermissions: {
      canRead: true,
      canWrite: writableSet.has(account.id),
      canSend: sendableSet.has(account.id),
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

async function normalizeDevicePermissionsLocal(user: AuthUser, value: unknown) {
  if (!Array.isArray(value)) return []

  const permissions = value.map((item) => {
    if (!item || typeof item !== 'object') {
      throw createHttpError(400, 'Agent 权限格式不正确', 'AGENT_PERMISSION_INVALID')
    }
    const permission = item as Record<string, unknown>
    return {
      accountId: normalizeRequiredPlainText(permission.accountId, '邮箱账号', 80),
      canRead: permission.canRead === true,
      canWrite: permission.canWrite === true,
      canSend: permission.canSend === true,
      canDelete: permission.canDelete === true,
      canDownloadAttachments: permission.canDownloadAttachments === true,
      isDefaultSender: permission.isDefaultSender === true,
    }
  })

  if (user.role === 'admin') {
    for (const grant of permissions) await assertMailboxAccess(user, grant.accountId, 'canWrite')
    return permissions
  }

  const settings = await getSystemSettingsLocal()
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
      throw createHttpError(403, '不能授权自己无权访问的邮箱', 'AGENT_PERMISSION_EXCEEDS_USER', { accountId: permission.accountId })
    }
    if (permission.canWrite && !writableSet.has(permission.accountId)) {
      throw createHttpError(403, '不能授权超过自身读写权限的能力', 'AGENT_PERMISSION_EXCEEDS_USER', { accountId: permission.accountId, permission: 'canWrite' })
    }
    if (permission.canSend && !sendableSet.has(permission.accountId)) {
      throw createHttpError(403, settings.allowUserSend ? '不能授权超过自身发信权限的能力' : '普通用户发信已被系统设置关闭，不能授权 Agent 发信', settings.allowUserSend ? 'AGENT_PERMISSION_EXCEEDS_USER' : 'USER_SEND_DISABLED', { accountId: permission.accountId, permission: 'canSend' })
    }

    return {
      ...permission,
      canDelete: false,
      canDownloadAttachments: permission.canDownloadAttachments && readableSet.has(permission.accountId),
    }
  })
}

export async function approveDeviceAuthorizationLocal(ctx: Koa.Context, user: AuthUser, input: {
  userCode: string
  agentName?: string | null
  mailboxPermissions: unknown[]
}) {
  const userCodeHash = hashAgentUserCodeLocal(input.userCode)
  const authorization = await prisma.agentDeviceAuthorization.findUnique({ where: { userCodeHash } })

  if (!authorization || authorization.status !== 'pending') {
    await auditDeviceAuthorizationFailureLocal(ctx, user, authorization?.id ?? null, 'agent.device_authorization.confirm.failure', '授权请求不存在或已过期')
    throw createHttpError(404, '授权请求不存在或已过期', 'AGENT_DEVICE_AUTH_NOT_FOUND')
  }

  if (authorization.expiresAt <= new Date()) {
    await prisma.agentDeviceAuthorization.update({
      where: { id: authorization.id },
      data: { status: 'expired' },
    }).catch(() => undefined)
    await auditDeviceAuthorizationFailureLocal(ctx, user, authorization.id, 'agent.device_authorization.expired', '授权请求已过期')
    throw createHttpError(404, '授权请求不存在或已过期', 'AGENT_DEVICE_AUTH_NOT_FOUND')
  }

  const permissions = normalizeAgentDefaultSenderLocal(await normalizeDevicePermissionsLocal(user, input.mailboxPermissions).catch(async (error) => {
    await auditDeviceAuthorizationFailureLocal(ctx, user, authorization.id, 'agent.device_authorization.confirm.failure', getUnknownErrorMessage(error))
    throw error
  }))
  const agentName = normalizeOptionalPlainText(input.agentName, 'Agent 名称', 120) || authorization.requestedAgentName
  const agentToken = issueAgentDeviceTokenLocal(authorization.id)
  const previousCredential = authorization.requestedMode === 'reauthorize' && authorization.previousCredentialId
    ? await prisma.agentCredential.findUnique({
        where: { id: authorization.previousCredentialId },
        include: { agentApp: { select: { id: true, name: true, createdByUserId: true } } },
      })
    : null

  if (authorization.requestedMode === 'reauthorize' && authorization.previousCredentialId) {
    if (!previousCredential) {
      await auditDeviceAuthorizationFailureLocal(ctx, user, authorization.id, 'agent.device_authorization.confirm.failure', '原 Credential 不存在，无法重新授权')
      throw createHttpError(404, '原 Credential 不存在，无法重新授权', 'AGENT_PREVIOUS_CREDENTIAL_NOT_FOUND')
    }
    await assertAgentManagementAccess(previousCredential.agentApp.id, user)
    if (user.role !== 'admin' && previousCredential.agentApp.createdByUserId !== user.id) {
      await auditDeviceAuthorizationFailureLocal(ctx, user, authorization.id, 'agent.device_authorization.confirm.failure', '不能重新授权不属于自己的 Agent Credential')
      throw createHttpError(403, '不能重新授权不属于自己的 Agent Credential', 'AGENT_PREVIOUS_CREDENTIAL_FORBIDDEN')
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
            tokenHash: hashAgentTokenLocal(agentToken),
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

  await writeAuditLog(ctx, {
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
    await writeAuditLog(ctx, {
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

export async function denyDeviceAuthorizationLocal(ctx: Koa.Context, user: AuthUser, userCode: string) {
  const userCodeHash = hashAgentUserCodeLocal(userCode)
  const authorization = await prisma.agentDeviceAuthorization.findUnique({ where: { userCodeHash } })
  if (!authorization || authorization.status !== 'pending') {
    throw createHttpError(404, '授权请求不存在或已处理', 'AGENT_DEVICE_AUTH_NOT_FOUND')
  }

  await prisma.agentDeviceAuthorization.update({
    where: { id: authorization.id },
    data: {
      status: 'denied',
      confirmedByUserId: user.id,
      deniedAt: new Date(),
    },
  })
  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action: 'agent.device_authorization.denied',
    targetType: 'agentDeviceAuthorization',
    targetId: authorization.id,
    status: 'failure',
    errorSummary: '用户拒绝 CLI 授权',
  })
}

async function auditDeviceAuthorizationFailureLocal(ctx: Koa.Context, user: AuthUser, authorizationId: string | null, action: string, summary: string) {
  await writeAuditLog(ctx, {
    actorType: 'user',
    actorId: user.id,
    actorEmail: user.email,
    action,
    targetType: 'agentDeviceAuthorization',
    targetId: authorizationId,
    status: 'failure',
    errorSummary: summary,
  })
}
