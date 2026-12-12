import type Koa from 'koa'
import { Prisma } from '@prisma/client'
import { createHttpError } from '../../shared/errors.js'
import { getSystemSettings } from '../../../../../server/utils/system-settings.js'
import { mailboxScope } from '../../../../../server/utils/auth.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAgent } from './auth.js'
import { type AgentIdentity, type AgentPermissionName } from './types.js'
import { writeAuditLog } from '../../shared/audit.js'

export async function agentMailboxScope(agentAppId: string, permission: AgentPermissionName = 'canRead'): Promise<Prisma.AccountWhereInput> {
  const app = await prisma.agentApp.findUnique({
    where: { id: agentAppId }, select: { createdBy: { select: { id: true, status: true, role: true } } },
  })
  if (!app) return { id: { in: [] } }
  if (!app.createdBy) return { ownerUserId: null }
  if (app.createdBy.status !== 'active') return { id: { in: [] } }
  if (permission === 'canSend' && app.createdBy.role !== 'admin' && !(await getSystemSettings()).allowUserSend) return { id: { in: [] } }
  const required = permission === 'canDownloadAttachments' ? 'canRead' : permission === 'canDelete' ? 'canWrite' : permission
  return { AND: [mailboxScope(app.createdBy, required), { OR: [{ ownerUserId: null }, { ownerUserId: app.createdBy.id }] }] }
}

async function getAgentAuthorizedAccountIdsLocal(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      account: { ...await agentMailboxScope(agentAppId, permission), status: { not: 'disabled' } },
    },
    select: { accountId: true },
  })
  return permissions.map((item) => item.accountId)
}

export async function getAgentAuthorizedMailboxAccountIdsLocal(agentAppId: string) {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      account: { ...await agentMailboxScope(agentAppId), status: { not: 'disabled' } },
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

export async function getAgentDefaultAccountIdsLocal(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      account: {
        ...await agentMailboxScope(agentAppId, permission),
        status: { not: 'disabled' },
        isAgentDedicated: true,
        defaultAgentAppId: agentAppId,
      },
    },
    select: { accountId: true },
  })
  return permissions.map((item) => item.accountId)
}

export async function getAgentDefaultScopedAccountIdsLocal(agentAppId: string, permission: AgentPermissionName = 'canRead') {
  const defaultAccountIds = await getAgentDefaultAccountIdsLocal(agentAppId, permission)
  if (defaultAccountIds.length) {
    return { accountIds: defaultAccountIds, defaultScoped: true }
  }
  return {
    accountIds: await getAgentAuthorizedAccountIdsLocal(agentAppId, permission),
    defaultScoped: false,
  }
}

export async function getAgentDefaultSenderAccountIdsLocal(agentAppId: string, permission: AgentPermissionName = 'canSend') {
  const permissions = await prisma.agentMailboxPermission.findMany({
    where: {
      agentAppId,
      [permission]: true,
      isDefaultSender: true,
      account: { ...await agentMailboxScope(agentAppId, permission), status: { not: 'disabled' } },
    },
    select: { accountId: true },
  })
  return permissions.map((item) => item.accountId)
}

export async function requireAgentAccountPermission(ctx: Koa.Context, accountId: string, permission: AgentPermissionName = 'canRead') {
  const agent = await requireAgent(ctx)
  await assertAgentAccountPermissionLocal(ctx, agent, accountId, permission)
  return agent
}

export async function assertAgentAccountPermissionLocal(ctx: Koa.Context, agent: AgentIdentity, accountId: string, permission: AgentPermissionName = 'canRead') {
  const authorized = await prisma.agentMailboxPermission.findFirst({
    where: {
      agentAppId: agent.id,
      account: await agentMailboxScope(agent.id, permission),
      accountId,
      [permission]: true,
    },
    include: {
      account: { select: { status: true } },
    },
  })

  if (!authorized) {
    await writeAuditLog(ctx, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.permission.denied',
      accountId,
      status: 'failure',
      errorSummary: `缺少 ${permission} 权限`,
    })
    throw createHttpError(403, 'Agent 没有该邮箱的操作权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED', { accountId, permission })
  }
  if (authorized.account.status === 'disabled') {
    await writeAuditLog(ctx, {
      actorType: 'agent',
      actorId: agent.id,
      actorEmail: agent.name,
      action: 'agent.permission.denied',
      accountId,
      status: 'failure',
      errorSummary: '邮箱账号已禁用',
      metadata: { permission, reason: 'disabled-account' },
    })
    throw createHttpError(403, '邮箱账号已禁用，Agent 不能访问', 'AGENT_ACCOUNT_DISABLED', { accountId, permission })
  }
}

export async function resolveAgentAccountForActionLocal(ctx: Koa.Context, agent: AgentIdentity, requestedAccountId: string | null | undefined, permission: AgentPermissionName) {
  if (requestedAccountId) {
    await assertAgentAccountPermissionLocal(ctx, agent, requestedAccountId, permission)
    return { accountId: requestedAccountId, inferred: false, reason: 'explicit' }
  }

  const defaultSenderAccountIds = permission === 'canSend'
    ? await getAgentDefaultSenderAccountIdsLocal(agent.id, permission)
    : []
  if (defaultSenderAccountIds.length === 1) {
    return { accountId: defaultSenderAccountIds[0], inferred: true, reason: 'default_sender' }
  }
  if (defaultSenderAccountIds.length > 1) {
    throw createHttpError(400, 'Agent 默认发件邮箱配置不唯一，请在设置中心修正', 'AGENT_DEFAULT_SENDER_AMBIGUOUS', {
      accountIds: defaultSenderAccountIds,
      permission,
    })
  }

  const dedicatedDefaultAccountIds = permission === 'canSend'
    ? await getAgentDefaultAccountIdsLocal(agent.id, permission)
    : []
  if (dedicatedDefaultAccountIds.length === 1) {
    return { accountId: dedicatedDefaultAccountIds[0], inferred: true, reason: 'dedicated_default' }
  }

  const authorizedAccountIds = await getAgentAuthorizedAccountIdsLocal(agent.id, permission)
  if (!authorizedAccountIds.length) {
    throw createHttpError(403, 'Agent 没有可用的邮箱操作权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED', { permission })
  }
  if (authorizedAccountIds.length === 1) {
    return { accountId: authorizedAccountIds[0], inferred: true, reason: 'single_authorized' }
  }

  throw createHttpError(400, 'Agent 已授权多个邮箱，请指定 accountId 或设置默认发件邮箱', 'AGENT_ACCOUNT_REQUIRED', {
    permission,
    accountIds: authorizedAccountIds,
  })
}

export async function requireAgentEmailPermission(ctx: Koa.Context, emailId: string, permission: AgentPermissionName = 'canRead') {
  const email = await prisma.email.findUnique({
    where: { id: emailId },
    select: { accountId: true },
  })
  if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
  const agent = await requireAgentAccountPermission(ctx, email.accountId, permission)
  return { agent, accountId: email.accountId }
}

export async function requireAgentEmailPermissionForAgent(ctx: Koa.Context, agent: AgentIdentity, emailId: string, permission: AgentPermissionName) {
  const email = await prisma.email.findUnique({ where: { id: emailId }, select: { accountId: true } })
  if (!email) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')
  await assertAgentAccountPermissionLocal(ctx, agent, email.accountId, permission)
  return { accountId: email.accountId }
}
