import type Router from '@koa/router'
import {
  asOptionalRecord,
  asRecord,
  normalizeOptionalPlainText,
  normalizeQueryLimit,
  parseJsonObject,
} from '../../shared/request.js'
import {
  normalizeAgentCreatePayload,
  normalizeAgentDefaultSenderLocal,
  normalizeAgentExpiresAt,
  normalizeAgentPatchPayload,
  normalizeAgentPermissions,
} from './validation.js'
import { adminAgentInclude, assertAgentManagementAccess, findAdminAgentOrThrow } from './management-service.js'
import { createHttpError, isPrismaForeignKeyError, isPrismaNotFound } from '../../shared/errors.js'
import { generateAgentApiKeyLocal } from './auth.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin, requireUser } from '../../shared/session.js'
import { visibleAuditScope } from '../../shared/audit-scope.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAgentsManagement(router: Router) {
  router.get('/api/admin/agents', async (ctx) => {
    const user = await requireUser(ctx)
    const agents = await prisma.agentApp.findMany({
      where: user.role === 'admin' ? { permissions: { none: { account: { ownerUserId: { not: null } } } } } : { createdByUserId: user.id },
      orderBy: { createdAt: 'desc' },
      include: adminAgentInclude(user),
    })

    ctx.body = { agents }
  })

  router.post('/api/admin/agents', async (ctx) => {
    const user = await requireUser(ctx)
    const payload = normalizeAgentCreatePayload(ctx.request.body)
    if (payload.permissions.length) {
      const allowedIds = new Set(await getAuthorizedAccountIds(user, 'canWrite') ?? [])
      if (payload.permissions.some((permission) => !allowedIds.has(permission.accountId))) {
        throw createHttpError(403, '只能为自己有权限的邮箱授权 Agent', 'AGENT_ACCOUNT_FORBIDDEN')
      }
    }
    const apiKey = generateAgentApiKeyLocal()
    const agent = await prisma.agentApp.create({
      data: {
        name: payload.name,
        description: payload.description,
        status: payload.status,
        callbackUrl: payload.callbackUrl,
        requireWriteConfirmation: payload.requireWriteConfirmation,
        allowWriteWithoutConfirmation: payload.allowWriteWithoutConfirmation,
        createdByUserId: user.id,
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
      include: adminAgentInclude(user),
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.agent.create',
      targetType: 'agentApp',
      targetId: agent.id,
      metadata: {
        permissionsCount: agent.permissions.length,
        credentialId: agent.credentials[0]?.id,
      },
    })

    ctx.body = { agent, apiKey: apiKey.raw }
  })

  router.patch('/api/admin/agents/:id', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent ID 不能为空', 'AGENT_ID_REQUIRED')

    if (user.role === 'admin') {
      await assertAgentManagementAccess(id, user)
    } else {
      const existing = await prisma.agentApp.findUnique({ where: { id }, select: { createdByUserId: true } })
      if (!existing) throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')
      if (existing.createdByUserId !== user.id) {
        throw createHttpError(403, '无权修改其他用户的 Agent', 'AGENT_FORBIDDEN')
      }
    }

    const body = asRecord(ctx.request.body)
    const data = normalizeAgentPatchPayload(body)
    const permissions = Array.isArray(body.permissions)
      ? normalizeAgentDefaultSenderLocal(normalizeAgentPermissions(body.permissions))
      : null

    if (permissions?.length) {
      const allowedIds = new Set(await getAuthorizedAccountIds(user, 'canWrite') ?? [])
      if (permissions.some((permission) => !allowedIds.has(permission.accountId))) {
        throw createHttpError(403, '只能为自己有权限的邮箱授权 Agent', 'AGENT_ACCOUNT_FORBIDDEN')
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.agentApp.update({ where: { id }, data })
      if (permissions) {
        await tx.agentMailboxPermission.deleteMany({ where: { agentAppId: id } })
        if (permissions.length) {
          await tx.agentMailboxPermission.createMany({
            data: permissions.map((permission) => ({ agentAppId: id, ...permission })),
          })
        }
      }
    }).catch((error) => {
      if (isPrismaNotFound(error)) {
        throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')
      }
      throw error
    })

    const agent = await findAdminAgentOrThrow(id, user)
    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.agent.update',
      targetType: 'agentApp',
      targetId: id,
      metadata: {
        fields: Object.keys(data),
        permissionsUpdated: Boolean(permissions),
        permissionsCount: agent.permissions.length,
      },
    })

    ctx.body = { agent }
  })

  router.get('/api/admin/agents/:id/audit', async (ctx) => {
    await requireAdmin(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent ID 不能为空', 'AGENT_ID_REQUIRED')

    const agent = await prisma.agentApp.findUnique({ where: { id }, select: { id: true } })
    if (!agent) throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')

    const limit = normalizeQueryLimit(ctx.query.limit, 50, 100)
    const logs = await prisma.auditLog.findMany({
      where: {
        AND: [await visibleAuditScope(ctx)],
        OR: [
          { actorType: 'agent', actorId: id },
          { targetType: 'agentApp', targetId: id },
          { metadataJson: { contains: id } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    ctx.body = {
      logs: logs.map((log) => ({
        ...log,
        metadata: parseJsonObject(log.metadataJson),
      })),
    }
  })

  router.post('/api/admin/agents/:id/credentials', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    if (!id) throw createHttpError(400, 'Agent ID 不能为空', 'AGENT_ID_REQUIRED')

    if (user.role === 'admin') {
      await assertAgentManagementAccess(id, user)
    } else {
      const existing = await prisma.agentApp.findUnique({ where: { id }, select: { createdByUserId: true } })
      if (!existing) throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')
      if (existing.createdByUserId !== user.id) {
        throw createHttpError(403, '无权操作其他用户的 Agent', 'AGENT_FORBIDDEN')
      }
    }

    const body = asOptionalRecord(ctx.request.body)
    const apiKey = generateAgentApiKeyLocal()
    const credential = await prisma.agentCredential.create({
      data: {
        agentAppId: id,
        name: normalizeOptionalPlainText(body.name, '密钥名称', 120) || '新密钥',
        tokenHash: apiKey.hash,
        expiresAt: normalizeAgentExpiresAt(body.expiresAt),
      },
      select: {
        id: true,
        name: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    }).catch((error) => {
      if (isPrismaForeignKeyError(error)) {
        throw createHttpError(404, 'Agent 不存在', 'AGENT_NOT_FOUND')
      }
      throw error
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
      action: 'admin.agent.credential.create',
      targetType: 'agentCredential',
      targetId: credential.id,
      metadata: { agentAppId: id },
    })

    ctx.body = { credential, apiKey: apiKey.raw }
  })

  router.delete('/api/admin/agents/:id/credentials/:credentialId', async (ctx) => {
    const user = await requireUser(ctx)
    const id = String(ctx.params.id || '')
    const credentialId = String(ctx.params.credentialId || '')
    if (!id || !credentialId) {
      throw createHttpError(400, 'Agent 密钥 ID 不能为空', 'AGENT_CREDENTIAL_ID_REQUIRED')
    }

    const credential = await prisma.agentCredential.findFirst({
      where: { id: credentialId, agentAppId: id },
      include: {
        agentApp: { select: { id: true, name: true, createdByUserId: true } },
      },
    })
    if (!credential) {
      throw createHttpError(404, 'Agent 密钥不存在', 'AGENT_CREDENTIAL_NOT_FOUND')
    }
    if (user.role !== 'admin' && credential.agentApp.createdByUserId !== user.id) {
      throw createHttpError(403, '无权撤销其他用户的 Agent 密钥', 'AGENT_FORBIDDEN')
    }

    await prisma.agentCredential.update({
      where: { id: credential.id },
      data: {
        status: 'revoked',
        revokedAt: new Date(),
      },
    })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: user.id,
      actorEmail: user.email,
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

    ctx.body = { ok: true }
  })
}
