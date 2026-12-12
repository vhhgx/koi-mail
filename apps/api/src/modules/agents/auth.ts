import type Koa from 'koa'
import { agentRateLimitBuckets, pruneRateLimitBuckets } from './rate-limit.js'
import { createHash, randomBytes } from 'node:crypto'
import { createHttpError } from '../../shared/errors.js'
import { getRequestIp, readBearerToken } from '../../shared/request.js'
import { getSystemSettingsLocal } from '../../shared/settings.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { type AgentIdentity } from './types.js'
import { writeAuditLog } from '../../shared/audit.js'

export function generateAgentApiKeyLocal() {
  const raw = `lm_${randomBytes(32).toString('base64url')}`
  return {
    raw,
    hash: hashAgentTokenLocal(raw),
  }
}

export function hashAgentTokenLocal(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export async function requireAgent(ctx: Koa.Context): Promise<AgentIdentity> {
  const token = readBearerToken(ctx)
  if (!token) {
    await writeAuditLog(ctx, {
      actorType: 'agent',
      action: 'agent.auth.failure',
      status: 'failure',
      errorSummary: '缺少 Agent API key',
    })
    throw createHttpError(401, 'Agent API key 不能为空', 'AGENT_API_KEY_REQUIRED')
  }

  return await authenticateAgentTokenLocal(ctx, token)
}

async function authenticateAgentTokenLocal(ctx: Koa.Context, token: string): Promise<AgentIdentity> {
  const credential = await prisma.agentCredential.findUnique({
    where: { tokenHash: hashAgentTokenLocal(token) },
    include: { agentApp: true },
  })
  const now = new Date()
  if (!credential) {
    await auditAgentAuthFailureLocal(ctx, 'unknown_token', 'Agent API key 不存在')
    throw createHttpError(401, 'Agent API key 无效或已过期', 'AGENT_API_KEY_INVALID')
  }
  if (credential.status !== 'active') {
    await auditAgentAuthFailureLocal(ctx, 'credential_revoked', 'Agent API key 已撤销', credential)
    throw createHttpError(401, 'Agent API key 已撤销', 'AGENT_API_KEY_REVOKED', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      status: credential.status,
    })
  }
  if (credential.expiresAt && credential.expiresAt <= now) {
    await auditAgentAuthFailureLocal(ctx, 'credential_expired', 'Agent API key 已过期', credential)
    throw createHttpError(401, 'Agent API key 已过期', 'AGENT_API_KEY_EXPIRED', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      expiresAt: credential.expiresAt.toISOString(),
    })
  }
  if (credential.agentApp.status !== 'active') {
    await auditAgentAuthFailureLocal(ctx, 'agent_disabled', 'Agent 应用已停用', credential)
    throw createHttpError(401, 'Agent 应用已停用', 'AGENT_DISABLED', {
      credentialId: credential.id,
      agentAppId: credential.agentAppId,
      status: credential.agentApp.status,
    })
  }

  const ip = getRequestIp(ctx)
  await assertAgentRateLimitLocal(ctx, credential.agentApp.id, credential.id, credential.agentApp.name, ip)
  await prisma.agentCredential.update({
    where: { id: credential.id },
    data: {
      lastUsedAt: now,
      lastUsedIp: ip,
    },
  }).catch(() => undefined)

  return {
    id: credential.agentApp.id,
    createdByUserId: credential.agentApp.createdByUserId,
    name: credential.agentApp.name,
    status: credential.agentApp.status,
    credentialId: credential.id,
    requireWriteConfirmation: credential.agentApp.requireWriteConfirmation,
    allowWriteWithoutConfirmation: credential.agentApp.allowWriteWithoutConfirmation,
  }
}

async function assertAgentRateLimitLocal(ctx: Koa.Context, agentAppId: string, credentialId: string, agentName: string, ip: string | null) {
  const settings = await getSystemSettingsLocal()
  const limit = settings.agentRateLimitPerMinute
  const key = `${credentialId}:${ip || 'unknown'}`
  const now = Date.now()
  pruneRateLimitBuckets(agentRateLimitBuckets, now)
  const existing = agentRateLimitBuckets.get(key)
  const bucket = existing && existing.resetAt > now
    ? existing
    : { count: 0, resetAt: now + 60_000 }

  bucket.count += 1
  agentRateLimitBuckets.set(key, bucket)
  if (bucket.count <= limit) return

  await writeAuditLog(ctx, {
    actorType: 'agent',
    actorId: agentAppId,
    actorEmail: agentName,
    action: 'agent.rate_limit',
    status: 'failure',
    errorSummary: `Agent API 每分钟限制 ${limit} 次`,
    metadata: { credentialId, ip, limit },
  })
  throw createHttpError(429, 'Agent API 调用过于频繁', 'AGENT_RATE_LIMITED', { limit })
}

async function auditAgentAuthFailureLocal(ctx: Koa.Context, reason: string, summary: string, credential?: {
  id: string
  agentAppId: string
  status: string
  type: string
  deviceName: string | null
  expiresAt: Date | null
  agentApp: { id: string, name: string, status: string }
} | null) {
  await writeAuditLog(ctx, {
    actorType: 'agent',
    actorId: credential?.agentApp.id,
    actorEmail: credential?.agentApp.name,
    action: 'agent.auth.failure',
    targetType: credential ? 'agentCredential' : undefined,
    targetId: credential?.id,
    status: 'failure',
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
