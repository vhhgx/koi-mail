import type Koa from 'koa'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { inferFolderRole } from '../sync/folders.js'
import { normalizeEmailListQuery } from '../../../../../server/utils/email-list-validation.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'


// Both views must use the same access, folder and date restrictions.
// Sender grouping intentionally has a narrower text search and no ticket filters.
export async function emailQuery(ctx: Koa.Context, view: 'messages' | 'senders') {
  const user = await requireUser(ctx)
  const query = normalizeEmailListQuery(ctx.query)
  if (query.view === 'history' && !query.accountId) return null
  if (query.accountId) await requireAccountPermission(ctx, query.accountId, 'canRead')
  const ids = query.view === 'history' ? null : await getAuthorizedAccountIds(user, 'canRead')
  if (ids && !ids.length) return null

  const viewFilter: Record<string, unknown> = query.accountId
    ? { accountId: query.accountId }
    : ids ? { accountId: { in: ids } } : {}
  if (query.view === 'new') viewFilter.isNew = true
  if (query.view === 'starred') viewFilter.isFlagged = true
  if (query.view === 'sent' || query.view === 'archive') {
    const folders = await prisma.email.findMany({
      where: { ...viewFilter, isDeleted: false },
      distinct: ['folder'],
      select: { folder: true },
    })
    viewFilter.folder = {
      in: folders.map(({ folder }) => folder).filter(folder =>
        inferFolderRole(folder) === query.view || (query.view === 'archive' && folder.toLowerCase() === 'archive'),
      ),
    }
  }

  const filters: Array<Record<string, unknown>> = []
  if (query.from) {
    filters.push({ OR: [{ fromName: { contains: query.from } }, { fromAddress: { contains: query.from } }] })
  }
  if (query.to) filters.push({ to: { contains: query.to } })
  if (query.subject) filters.push({ subject: { contains: query.subject } })
  if (view === 'messages') {
    const fromExact = typeof ctx.query.fromExact === 'string' ? ctx.query.fromExact.trim().toLowerCase() : ''
    if (fromExact) {
      filters.push({ fromAddress: { equals: fromExact } })
    }
    const labelFilter = typeof ctx.query.label === 'string' ? ctx.query.label.trim() : ''
    if (labelFilter) {
      filters.push({ labelsJson: { contains: JSON.stringify(labelFilter) } })
    }
    if (query.agentTicketStatus) filters.push({ agentTicketStatus: query.agentTicketStatus })
    if (query.agentTicketAssignee) filters.push({ agentTicketAssignee: { contains: query.agentTicketAssignee } })
    if (query.assignedOnly) filters.push({ assignmentSourceEmailId: { not: null } })
    if (query.search) {
      const searchIds = await searchEmailIdsLocal(query.search, Math.max(query.take * 10, 500))
      filters.push(searchIds
        ? {
            OR: [
              { id: { in: searchIds } },
              { translatedSubject: { contains: query.search } },
              { translatedText: { contains: query.search } },
            ],
          }
        : {
            OR: [
              { subject: { contains: query.search } },
              { fromName: { contains: query.search } },
              { fromAddress: { contains: query.search } },
              { to: { contains: query.search } },
              { cc: { contains: query.search } },
              { snippet: { contains: query.search } },
              { translatedSubject: { contains: query.search } },
              { translatedText: { contains: query.search } },
            ],
          })
    }
  } else if (query.search) {
    filters.push({
      OR: [
        { subject: { contains: query.search } },
        { fromName: { contains: query.search } },
        { fromAddress: { contains: query.search } },
        { snippet: { contains: query.search } },
      ],
    })
  }

  const emailWhere: Record<string, unknown> = {
    ...viewFilter,
    ...(query.folder ? { folder: query.folder } : {}),
    isDeleted: false,
    ...(typeof query.hasAttachment === 'boolean' ? { hasAttachment: query.hasAttachment } : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          date: {
            ...(query.dateFrom ? { gte: query.dateFrom } : {}),
            ...(query.dateTo ? { lte: query.dateTo } : {}),
          },
        }
      : {}),
    ...(filters.length ? { AND: filters } : {}),
  }
  return { query, where: emailWhere }
}

async function searchEmailIdsLocal(search: string, limit: number) {
  const expression = search
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `"${term.replace(/"/g, '""')}"`)
    .join(' AND ')
  if (!expression) return null
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ emailId: string }>>(
      'SELECT "emailId" FROM "EmailSearch" WHERE "EmailSearch" MATCH ? LIMIT ?',
      expression,
      Math.min(limit, 2000),
    )
    return rows.map((row) => row.emailId)
  } catch {
    // Development databases created with db push do not contain the migration-managed FTS table.
    return null
  }
}
