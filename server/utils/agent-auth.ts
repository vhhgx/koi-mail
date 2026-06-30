import { createHash, randomBytes } from 'node:crypto'
import { getHeader, type H3Event } from 'h3'
import { auditFailure, auditSuccess } from './audit'
import { prisma } from './prisma'
import { getCachedSystemSettings } from './system-settings'
import { createApiError } from './route-errors'

export type AgentPermissionName = 'canRead' | 'canWrite' | 'canSend' | 'canDelete' | 'canDownloadAttachments'

type AgentRateBucket = {
  count: number
  resetAt: number
}

export type AgentIdentity = {
  id: string
  name: string
  status: string
  credentialId: string
  requireWriteConfirmation: boolean
  allowWriteWithoutConfirmation: boolean
}

const globalForAgentRateLimit = globalThis as unknown as {
  agentRateLimitBuckets?: Map<string, AgentRateBucket>
}

const agentRateLimitBuckets = globalForAgentRateLimit.agentRateLimitBuckets ?? new Map<string, AgentRateBucket>()
globalForAgentRateLimit.agentRateLimitBuckets = agentRateLimitBuckets

export function generateAgentApiKey() {
  const raw = `lm_${randomBytes(32).toString('base64url')}`
  return {
    raw,
    hash: hashAgentToken(raw),
  }
}

export function hashAgentToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function requireAgent(event: H3Event) {
  const token = readBearerToken(event)
  if (!token) {
    await auditFailure(event, {
      actorType: 'agent',
      action: 'agent.auth.failure',
      errorSummary: '缺少 Agent API key',
    })
    throw createApiError(401, 'AGENT_API_KEY_REQUIRED', 'Agent API key 不能为空')
  }

  return await authenticateAgentToken(token, {
    event,
    ip: getRequestIp(event),
  })
}

export async function authenticateAgentToken(
  token: string,
  options: {
    event?: H3Event | null
    ip?: string | null
  } = {},
): Promise<AgentIdentity> {
  const credential = await prisma.agentCredential.findUnique({
    where: { tokenHash: hashAgentToken(token) },
    include: {
      agentApp: true,
    },
  })

  const now = new Date()
  if (!credential) {
    await auditAgentAuthFailure(options.event ?? null, 'unknown_token', 'Agent API key 不存在')
    throw createApiError(401, 'AGENT_API_KEY_INVALID', 'Agent API key 无效或已过期')
  }

  if (credential.status !== 'active') {
    await auditAgentAuthFailure(options.event ?? null, 'credential_revoked', 'Agent API key 已撤销', credential)
    throw createApiError(401, 'AGENT_API_KEY_REVOKED', 'Agent API key 已撤销', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      status: credential.status,
    })
  }

  if (credential.expiresAt && credential.expiresAt <= now) {
    await auditAgentAuthFailure(options.event ?? null, 'credential_expired', 'Agent API key 已过期', credential)
    throw createApiError(401, 'AGENT_API_KEY_EXPIRED', 'Agent API key 已过期', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      expiresAt: credential.expiresAt.toISOString(),
    })
  }

  if (credential.agentApp.status !== 'active') {
    await auditAgentAuthFailure(options.event ?? null, 'agent_disabled', 'Agent 应用已停用', credential)
    throw createApiError(401, 'AGENT_DISABLED', 'Agent 应用已停用', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      status: credential.agentApp.status,
    })
  }

  const ip = options.ip ?? null
  await assertAgentRateLimit(options.event ?? null, credential.agentApp.id, credential.id, credential.agentApp.name, ip)

  await prisma.agentCredential.update({
    where: { id: credential.id },
    data: {
      lastUsedAt: now,
      lastUsedIp: ip,
    },
  }).catch(() => undefined)

  return {
    id: credential.agentApp.id,
    name: credential.agentApp.name,
    status: credential.agentApp.status,
    credentialId: credential.id,
    requireWriteConfirmation: credential.agentApp.requireWriteConfirmation,
    allowWriteWithoutConfirmation: credential.agentApp.allowWriteWithoutConfirmation,
  }
}

async function auditAgentAuthFailure(
  event: H3Event | null,
  reason: string,
  summary: string,
  credential?: {
    id: string
    agentAppId: string
    status: string
    type: string
    deviceName: string | null
    expiresAt: Date | null
    agentApp: {
      id: string
      name: string
      status: string
    }
  } | null,
) {
  await auditFailure(event, {
    actorType: 'agent',
    actorId: credential?.agentApp.id,
    actorEmail: credential?.agentApp.name,
    action: 'agent.auth.failure',
    targetType: credential ? 'agentCredential' : undefined,
    targetId: credential?.id,
    errorSummary: summary,
    metadata: {
      reason,
      ...(credential
        ? {
            agentAppId: credential.agentAppId,
            agentName: credential.agentApp.name,
            agentStatus: credential.agentApp.status,
            credentialId: credential.id,
            credentialStatus: credential.status,
            credentialType: credential.type,
            deviceName: credential.deviceName,
            expiresAt: credential.expiresAt?.toISOString() ?? null,
          }
        : {}),
    },
  })
}

export async function getAgentAuthorizedAccountIds(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      account: { status: { not: 'disabled' } },
    },
    select: { accountId: true },
  })
  return permissions.map((item) => item.accountId)
}

export async function getAgentAuthorizedMailboxAccountIds(agentAppId: string) {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      account: { status: { not: 'disabled' } },
      OR: [
        { canRead: true },
        { canWrite: true },
        { canSend: true },
        { canDelete: true },
        { canDownloadAttachments: true },
      ],
    },
    select: { accountId: true },
  })
  return permissions.map((item) => item.accountId)
}

export async function getAgentDefaultAccountIds(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      account: {
        status: { not: 'disabled' },
        isAgentDedicated: true,
        defaultAgentAppId: agentAppId,
      },
    },
    select: { accountId: true },
  })

  return permissions.map((item) => item.accountId)
}

export async function getAgentDefaultScopedAccountIds(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const defaultAccountIds = await getAgentDefaultAccountIds(agentAppId, permission)
  if (defaultAccountIds.length) {
    return {
      accountIds: defaultAccountIds,
      defaultScoped: true,
    }
  }

  return {
    accountIds: await getAgentAuthorizedAccountIds(agentAppId, permission),
    defaultScoped: false,
  }
}

export async function getAgentDefaultSenderAccountIds(agentAppId: string, permission: AgentPermissionName = 'canSend') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      isDefaultSender: true,
      account: { status: { not: 'disabled' } },
    },
    select: { accountId: true },
  })

  return permissions.map((item) => item.accountId)
}

export async function resolveAgentAccountForAction(
  event: H3Event | null,
  agent: AgentIdentity,
  requestedAccountId: string | null | undefined,
  permission: AgentPermissionName,
) {
  if (requestedAccountId) {
    await assertAgentAccountPermission(event, agent, requestedAccountId, permission)
    return {
      accountId: requestedAccountId,
      inferred: false,
      reason: 'explicit',
    }
  }

  const defaultSenderAccountIds = permission === 'canSend'
    ? await getAgentDefaultSenderAccountIds(agent.id, permission)
    : []
  if (defaultSenderAccountIds.length === 1) {
    return {
      accountId: defaultSenderAccountIds[0],
      inferred: true,
      reason: 'default_sender',
    }
  }

  if (defaultSenderAccountIds.length > 1) {
    throw createApiError(400, 'AGENT_DEFAULT_SENDER_AMBIGUOUS', 'Agent 默认发件邮箱配置不唯一，请在设置中心修正', {
      accountIds: defaultSenderAccountIds,
      permission,
    })
  }

  const dedicatedDefaultAccountIds = permission === 'canSend'
    ? await getAgentDefaultAccountIds(agent.id, permission)
    : []
  if (dedicatedDefaultAccountIds.length === 1) {
    return {
      accountId: dedicatedDefaultAccountIds[0],
      inferred: true,
      reason: 'dedicated_default',
    }
  }

  const authorizedAccountIds = await getAgentAuthorizedAccountIds(agent.id, permission)
  if (!authorizedAccountIds.length) {
    throw createApiError(403, 'AGENT_MAILBOX_PERMISSION_REQUIRED', 'Agent 没有可用的邮箱操作权限', { permission })
  }

  if (authorizedAccountIds.length === 1) {
    return {
      accountId: authorizedAccountIds[0],
      inferred: true,
      reason: 'single_authorized',
    }
  }

  throw createApiError(400, 'AGENT_ACCOUNT_REQUIRED', 'Agent 已授权多个邮箱，请指定 accountId 或设置默认发件邮箱', {
    permission,
    accountIds: authorizedAccountIds,
  })
}

export async function requireAgentAccountPermission(
  event: H3Event,
  accountId: string,
  permission: AgentPermissionName = 'canRead',
) {
  const agent = await requireAgent(event)
  await assertAgentAccountPermission(event, agent, accountId, permission)
  return agent
}

export async function assertAgentAccountPermission(
  event: H3Event | null,
  agent: AgentIdentity,
  accountId: string,
  permission: AgentPermissionName = 'canRead',
) {
  const authorized = await prisma.agentMailboxPermission.findFirst({
    where: {
      agentAppId: agent.id,
      accountId,
      [permission]: true,
    },
    include: {
      account: { select: { status: true } },
    },
  })

  if (!authorized) {
    await auditFailure(event, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.permission.denied',
      accountId,
      errorSummary: `缺少 ${permission} 权限`,
    })
    throw createApiError(403, 'AGENT_MAILBOX_PERMISSION_REQUIRED', 'Agent 没有该邮箱的操作权限', { accountId, permission })
  }

  if (authorized.account.status === 'disabled') {
    await auditFailure(event, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.permission.denied',
      accountId,
      errorSummary: '邮箱账号已禁用',
      metadata: { permission, reason: 'disabled-account' },
    })
    throw createApiError(403, 'AGENT_ACCOUNT_DISABLED', '邮箱账号已禁用，Agent 不能访问', { accountId, permission })
  }

  return agent
}

export async function requireAgentEmailPermission(
  event: H3Event,
  emailId: string,
  permission: AgentPermissionName = 'canRead',
) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { accountId: true },
  })

  if (!email) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  const agent = await requireAgentAccountPermission(event, email.accountId, permission)
  return { agent, accountId: email.accountId }
}

export async function assertAgentEmailPermission(
  event: H3Event | null,
  agent: AgentIdentity,
  emailId: string,
  permission: AgentPermissionName = 'canRead',
) {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { accountId: true },
  })

  if (!email) {
    throw createApiError(404, 'EMAIL_NOT_FOUND', '邮件不存在')
  }

  await assertAgentAccountPermission(event, agent, email.accountId, permission)
  return { agent, accountId: email.accountId }
}

export async function auditAgentSuccess(
  event: H3Event | null,
  agent: { id: string, name: string, credentialId?: string | null },
  input: {
    action: string
    targetType?: string
    targetId?: string
    accountId?: string
    metadata?: Record<string, unknown>
  },
) {
  await auditSuccess(event, {
    actorType: 'agent',
    actorId: agent.id,
    actorEmail: agent.name,
    ...input,
    metadata: {
      agentAppId: agent.id,
      ...(agent.credentialId ? { credentialId: agent.credentialId } : {}),
      ...(input.metadata ?? {}),
    },
  })
}

function readBearerToken(event: H3Event) {
  const header = getHeader(event, 'authorization')
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token || null
}

async function assertAgentRateLimit(event: H3Event | null, agentAppId: string, credentialId: string, agentName: string, ip: string | null) {
  const limit = getCachedSystemSettings().agentRateLimitPerMinute
  const key = `${credentialId}:${ip || 'unknown'}`
  const now = Date.now()
  const existing = agentRateLimitBuckets.get(key)
  const bucket = existing && existing.resetAt > now
    ? existing
    : { count: 0, resetAt: now + 60_000 }

  bucket.count += 1
  agentRateLimitBuckets.set(key, bucket)

  if (bucket.count <= limit) {
    return
  }

  await auditFailure(event, {
    actorType: 'agent',
    actorId: agentAppId,
    actorEmail: agentName,
    action: 'agent.rate_limit',
    errorSummary: `Agent API 每分钟限制 ${limit} 次`,
    metadata: { credentialId, ip, limit },
  })
  throw createApiError(429, 'AGENT_RATE_LIMITED', 'Agent API 调用过于频繁', { limit })
}

function getRequestIp(event: H3Event) {
  return getHeader(event, 'x-forwarded-for')?.split(',')[0]?.trim()
    ?? getHeader(event, 'x-real-ip')
    ?? event.node.req.socket.remoteAddress
    ?? null
}
