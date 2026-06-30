import { auditAgentSuccess, getAgentDefaultScopedAccountIds, requireAgent, requireAgentAccountPermission } from '../../utils/agent-auth'
import { mapEmailRecord } from '../../utils/mail'
import { prisma } from '../../utils/prisma'
import { createApiError } from '../../utils/route-errors'

const MAX_TAKE = 100

export default defineEventHandler(async (event) => {
  const agent = await requireAgent(event)
  const query = getQuery(event)
  const take = normalizeTake(query.take)
  const accountId = normalizeString(query.accountId)
  const search = normalizeString(query.search)
  const folder = normalizeString(query.folder)
  const unread = normalizeBoolean(query.unread)
  const hasAttachment = normalizeBoolean(query.hasAttachment)

  const scopedAccounts = accountId
    ? { accountIds: [accountId], defaultScoped: false }
    : await getAgentDefaultScopedAccountIds(agent.id, 'canRead')

  if (accountId) {
    await requireAgentAccountPermission(event, accountId, 'canRead')
  }

  if (!scopedAccounts.accountIds.length) {
    throw createApiError(403, 'AGENT_MAILBOX_PERMISSION_REQUIRED', 'Agent 没有可读取的邮箱权限', {
      permission: 'canRead',
      defaultScoped: scopedAccounts.defaultScoped,
    })
  }

  const filters = [
    search
      ? {
          OR: [
            { subject: { contains: search } },
            { fromName: { contains: search } },
            { fromAddress: { contains: search } },
            { to: { contains: search } },
            { cc: { contains: search } },
            { snippet: { contains: search } },
          ],
        }
      : null,
  ].filter(Boolean)

  const messages = await prisma.email.findMany({
    where: {
      accountId: { in: scopedAccounts.accountIds },
      isDeleted: false,
      ...(folder ? { folder } : {}),
      ...(typeof unread === 'boolean' ? { isRead: !unread } : {}),
      ...(typeof hasAttachment === 'boolean' ? { hasAttachment } : {}),
      ...(filters.length ? { AND: filters } : {}),
    },
    orderBy: [{ date: 'desc' }, { uid: 'desc' }],
    take,
    include: {
      account: {
        select: { id: true, email: true, provider: true, displayName: true },
      },
    },
  })

  await auditAgentSuccess(event, agent, {
    action: 'agent.messages.list',
    targetType: 'email',
    accountId,
    metadata: { take, search: Boolean(search), count: messages.length, defaultScoped: scopedAccounts.defaultScoped },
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
})

function normalizeTake(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  const parsed = Number(item)
  if (!Number.isFinite(parsed)) return 30
  return Math.min(Math.max(Math.trunc(parsed), 1), MAX_TAKE)
}

function normalizeString(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  return typeof item === 'string' && item.trim() ? item.trim() : null
}

function normalizeBoolean(value: unknown) {
  const item = Array.isArray(value) ? value[0] : value
  if (item === 'true') return true
  if (item === 'false') return false
  return null
}
