import type Router from '@koa/router'
import { attachmentCategoryWhere, classifyAttachmentCategory } from './category.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { isInvoiceAttachment } from '../emails/analysis.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAccountPermission } from '../../shared/permissions.js'
import { requireUser } from '../../shared/session.js'

export function registerAttachmentsList(router: Router) {
  router.get('/api/attachments', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    if (authorizedAccountIds && !authorizedAccountIds.length) {
      ctx.body = { attachments: [], total: 0, hasMore: false, nextOffset: 0 }
      return
    }

    const q = typeof ctx.query.q === 'string' ? ctx.query.q.trim().toLowerCase() : ''
    const category = typeof ctx.query.category === 'string' ? ctx.query.category.trim().toLowerCase() : 'all'
    const accountId = typeof ctx.query.accountId === 'string' && ctx.query.accountId !== 'all' ? ctx.query.accountId.trim() : ''
    const sort = ctx.query.sort === 'asc' ? 'asc' : 'desc'
    const limit = Math.min(100, Math.max(1, Number(ctx.query.limit) || 50))
    const offset = Math.max(0, Number(ctx.query.offset) || 0)

    if (accountId) {
      await requireAccountPermission(ctx, accountId, 'canRead')
    }

    // 搜索、排序、分类都下推到 SQL；只有发票识别依赖 JS 逻辑，需要回退到内存过滤。
    const needsJsCategoryFilter = category === 'invoice'
    const where = {
      AND: [
        { emailId: { not: null } },
        {
          OR: [
            { disposition: null },
            { disposition: { not: 'inline' } },
            { contentId: null },
          ],
        },
        { email: { isDeleted: false } },
        ...(accountId
          ? [{ accountId }]
          : authorizedAccountIds
            ? [{ accountId: { in: authorizedAccountIds } }]
            : []),
        ...(category && category !== 'all' && !needsJsCategoryFilter
          ? [attachmentCategoryWhere(category)]
          : []),
        ...(q
          ? [{
              OR: [
                { filename: { contains: q } },
                { email: { subject: { contains: q } } },
                { email: { fromName: { contains: q } } },
                { email: { fromAddress: { contains: q } } },
              ],
            }]
          : []),
      ],
    }
    const orderBy = [{ email: { date: sort } }, { createdAt: sort }] as const
    const select = {
      id: true,
      accountId: true,
      emailId: true,
      source: true,
      filename: true,
      contentType: true,
      size: true,
      scanStatus: true,
      scanVerdict: true,
      pdfPageCount: true,
      previewStatus: true,
      createdAt: true,
      email: {
        select: {
          id: true,
          subject: true,
          fromName: true,
          fromAddress: true,
          date: true,
        },
      },
      account: {
        select: {
          id: true,
          email: true,
          alias: true,
          color: true,
          provider: true,
          host: true,
        },
      },
    }

    if (!needsJsCategoryFilter) {
      const [total, rows] = await Promise.all([
        prisma.mailAttachment.count({ where }),
        prisma.mailAttachment.findMany({ where, orderBy: [...orderBy], skip: offset, take: limit, select }),
      ])
      const page = rows.map((row) => ({
        ...row,
        category: classifyAttachmentCategory(row.contentType, row.filename),
      }))
      const nextOffset = offset + page.length
      ctx.body = { attachments: page, total, hasMore: nextOffset < total, nextOffset }
      return
    }

    const rows = await prisma.mailAttachment.findMany({ where, orderBy: [...orderBy], select })

    const filtered = rows
      .map((row) => ({
        ...row,
        category: classifyAttachmentCategory(row.contentType, row.filename),
      }))
      .filter((row) => {
        if (category === 'invoice') {
          return isInvoiceAttachment(row.filename, row.email?.subject || '')
        }
        return row.category === category
      })

    const total = filtered.length
    const page = filtered.slice(offset, offset + limit)
    const nextOffset = offset + page.length
    ctx.body = {
      attachments: page,
      total,
      hasMore: nextOffset < total,
      nextOffset,
    }
  })
}
