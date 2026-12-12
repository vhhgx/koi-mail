import type Koa from 'koa'
import {
  assertAgentAccountPermissionLocal,
  getAgentDefaultScopedAccountIdsLocal,
  requireAgentEmailPermissionForAgent,
} from '../../agents/permissions.js'
import {
  normalizeMcpOptionalBooleanLocal,
  normalizeMcpOptionalDateLocal,
  normalizeMcpOptionalString,
} from '../arguments.js'
import { auditAgentSuccessLocal } from '../../agents/audit.js'
import { buildMcpMessageAnalysisLocal, uniqueMcpStringsLocal } from '../analysis.js'
import { createHttpError } from '../../../shared/errors.js'
import { deserializeMessageReferencesLocal } from '../../agents/outgoing.js'
import { mapEmailRecord } from '../../emails/serializer.js'
import { normalizeAgentTake } from '../../agents/validation.js'
import { normalizeRequiredString } from '../../compose/fields.js'
import { prisma } from '../../../../../../server/utils/prisma.js'
import { type AgentIdentity } from '../../agents/types.js'

export async function mcpListMessages(ctx: Koa.Context, agent: AgentIdentity, toolName: string, args: Record<string, unknown>) {
  const accountId = normalizeMcpOptionalString(args.accountId, 80)
  const take = normalizeAgentTake(args.take)
  const scopedAccounts = accountId
    ? { accountIds: [accountId], defaultScoped: false }
    : await getAgentDefaultScopedAccountIdsLocal(agent.id, 'canRead')
  if (accountId) await assertAgentAccountPermissionLocal(ctx, agent, accountId, 'canRead')
  if (!scopedAccounts.accountIds.length) {
    throw createHttpError(403, 'Agent 没有可读取的邮箱权限', 'AGENT_MAILBOX_PERMISSION_REQUIRED', {
      permission: 'canRead',
      defaultScoped: scopedAccounts.defaultScoped,
    })
  }

  const messages = await prisma.email.findMany({
    where: buildMcpMessageWhereLocal(scopedAccounts.accountIds, args),
    orderBy: [{ date: 'desc' }, { uid: 'desc' }],
    take,
    include: {
      account: { select: { id: true, email: true, provider: true, displayName: true } },
    },
  })

  await auditAgentSuccessLocal(ctx, agent, {
    action: toolName === 'search_messages' ? 'mcp.search_messages' : 'mcp.list_messages',
    targetType: 'email',
    accountId,
    metadata: {
      take,
      filters: summarizeMcpMessageFiltersLocal(args),
      count: messages.length,
      defaultScoped: scopedAccounts.defaultScoped,
    },
  })

  return {
    defaultScoped: scopedAccounts.defaultScoped,
    messages: messages.map((message) => ({
      ...mapEmailRecord(message),
      bodyHtml: undefined,
      bodyText: undefined,
      account: message.account,
      untrustedContent: true,
    })),
  }
}

function buildMcpMessageWhereLocal(accountIds: string[], args: Record<string, unknown>) {
  const search = normalizeMcpOptionalString(args.search, 120)
  const folder = normalizeMcpOptionalString(args.folder, 255)
  const from = normalizeMcpOptionalString(args.from, 255) ?? normalizeMcpOptionalString(args.fromAddress, 255)
  const hasAttachment = normalizeMcpOptionalBooleanLocal(args.hasAttachment)
  const unread = normalizeMcpOptionalBooleanLocal(args.unread)
  const dateFrom = normalizeMcpOptionalDateLocal(args.dateFrom)
  const dateTo = normalizeMcpOptionalDateLocal(args.dateTo)
  const filters: Array<Record<string, unknown>> = []

  if (search) {
    filters.push({
      OR: [
        { subject: { contains: search } },
        { fromName: { contains: search } },
        { fromAddress: { contains: search } },
        { to: { contains: search } },
        { cc: { contains: search } },
        { snippet: { contains: search } },
        { bodyText: { contains: search } },
      ],
    })
  }
  if (from) {
    filters.push({
      OR: [
        { fromName: { contains: from } },
        { fromAddress: { contains: from } },
      ],
    })
  }

  return {
    accountId: { in: accountIds },
    isDeleted: false,
    ...(folder ? { folder } : {}),
    ...(typeof hasAttachment === 'boolean' ? { hasAttachment } : {}),
    ...(typeof unread === 'boolean' ? { isRead: !unread } : {}),
    ...(dateFrom || dateTo
      ? {
          date: {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          },
        }
      : {}),
    ...(filters.length ? { AND: filters } : {}),
  }
}

function summarizeMcpMessageFiltersLocal(args: Record<string, unknown>) {
  return {
    search: Boolean(normalizeMcpOptionalString(args.search, 120)),
    folder: normalizeMcpOptionalString(args.folder, 255),
    from: normalizeMcpOptionalString(args.from, 255) ?? normalizeMcpOptionalString(args.fromAddress, 255),
    hasAttachment: normalizeMcpOptionalBooleanLocal(args.hasAttachment),
    unread: normalizeMcpOptionalBooleanLocal(args.unread),
    dateFrom: normalizeMcpOptionalString(args.dateFrom, 80),
    dateTo: normalizeMcpOptionalString(args.dateTo, 80),
  }
}

export async function mcpReadMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canRead')
  const email = await prisma.email.findUnique({
    where: { id },
    include: {
      attachments: { select: { id: true, filename: true, contentType: true, size: true, disposition: true, pdfPageCount: true, previewStatus: true, previewError: true } },
      account: { select: { id: true, email: true, provider: true, displayName: true } },
    },
  })
  if (!email || email.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.read_message',
    targetType: 'email',
    targetId: id,
    accountId,
  })

  return {
    message: {
      ...mapEmailRecord(email),
      bodyHtml: undefined,
      bodyText: email.bodyText ?? email.snippet ?? '',
      account: email.account,
      attachments: email.attachments,
      untrustedContent: true,
      htmlOmitted: true,
    },
  }
}

export async function mcpAnalyzeMessage(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canRead')
  const email = await prisma.email.findUnique({
    where: { id },
    include: {
      attachments: { select: { id: true, filename: true, contentType: true, size: true, disposition: true, scanStatus: true, scanVerdict: true, scanDetail: true, pdfPageCount: true, previewStatus: true, previewError: true } },
      account: { select: { id: true, email: true, provider: true, displayName: true } },
    },
  })
  if (!email || email.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  const analysis = buildMcpMessageAnalysisLocal(email)
  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.analyze_message',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: {
      attachmentCount: email.attachments.length,
      todoCount: analysis.todoItems.length,
      deadlineCount: analysis.deadlines.length,
      riskCount: analysis.riskHints.length,
    },
  })

  return {
    message: {
      ...mapEmailRecord(email),
      bodyHtml: undefined,
      bodyText: email.bodyText ?? email.snippet ?? '',
      account: email.account,
      attachments: email.attachments,
      untrustedContent: true,
      htmlOmitted: true,
    },
    analysis,
  }
}

export async function mcpReadThread(ctx: Koa.Context, agent: AgentIdentity, args: Record<string, unknown>) {
  const id = normalizeRequiredString(args.id, 'id', 80)
  const { accountId } = await requireAgentEmailPermissionForAgent(ctx, agent, id, 'canRead')
  const source = await prisma.email.findUnique({
    where: { id },
    select: { id: true, accountId: true, messageId: true, inReplyTo: true, referencesJson: true, isDeleted: true },
  })
  if (!source || source.isDeleted) throw createHttpError(404, '邮件不存在', 'EMAIL_NOT_FOUND')

  const threadIds = uniqueMcpStringsLocal([source.messageId, source.inReplyTo, ...deserializeMessageReferencesLocal(source.referencesJson)])
  const messages = await prisma.email.findMany({
    where: {
      accountId,
      isDeleted: false,
      OR: [
        { id: source.id },
        ...(threadIds.length
          ? [
              { messageId: { in: threadIds } },
              { inReplyTo: { in: threadIds } },
              ...threadIds.map((threadId) => ({ referencesJson: { contains: threadId } })),
            ]
          : []),
      ],
    },
    orderBy: [{ date: 'asc' }, { uid: 'asc' }],
    take: normalizeAgentTake(args.take),
    include: {
      attachments: { select: { id: true, filename: true, contentType: true, size: true, disposition: true, pdfPageCount: true, previewStatus: true, previewError: true } },
      account: { select: { id: true, email: true, provider: true, displayName: true } },
    },
  })

  await auditAgentSuccessLocal(ctx, agent, {
    action: 'mcp.read_thread',
    targetType: 'email',
    targetId: id,
    accountId,
    metadata: { count: messages.length, threadKeyCount: threadIds.length },
  })

  return {
    thread: {
      sourceMessageId: id,
      threadKeys: threadIds,
      messages: messages.map((message) => ({
        ...mapEmailRecord(message),
        bodyHtml: undefined,
        bodyText: message.bodyText ?? message.snippet ?? '',
        account: message.account,
        attachments: message.attachments,
        untrustedContent: true,
        htmlOmitted: true,
      })),
    },
  }
}
