import type Router from '@koa/router'
import { buildStoredZip, type StoredZipEntry, uniqueZipEntryName } from '../../../../../server/utils/zip.js'
import { createHttpError } from '../../shared/errors.js'
import { getAuthorizedAccountIds } from '../../../../../server/utils/auth.js'
import { isInvoiceAttachment } from '../emails/analysis.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { readStoredAttachmentContent } from '../../../../../server/utils/attachments.js'
import { requireUser } from '../../shared/session.js'

export function registerAttachmentsInvoices(router: Router) {
  router.get('/api/attachments/export-invoices', async (ctx) => {
    const user = await requireUser(ctx)
    const authorizedAccountIds = await getAuthorizedAccountIds(user, 'canRead')
    if (authorizedAccountIds && !authorizedAccountIds.length) {
      throw createHttpError(404, '没有可导出的发票附件', 'INVOICE_EXPORT_EMPTY')
    }
    const rows = await prisma.mailAttachment.findMany({
      where: {
        emailId: { not: null },
        email: { isDeleted: false },
        ...(authorizedAccountIds ? { accountId: { in: authorizedAccountIds } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
      include: { email: { select: { subject: true } } },
    })
    const invoiceRows = rows.filter((row) => isInvoiceAttachment(row.filename, row.email?.subject || '')).slice(0, 50)
    if (!invoiceRows.length) {
      throw createHttpError(404, '未找到发票或账单类附件', 'INVOICE_EXPORT_EMPTY')
    }
    const usedNames = new Set<string>()
    const entries: StoredZipEntry[] = []
    for (const row of invoiceRows) {
      const content = await readStoredAttachmentContent(row)
      if (!content) continue
      entries.push({
        name: uniqueZipEntryName(row.filename, usedNames),
        content,
      })
    }
    if (!entries.length) {
      throw createHttpError(404, '发票附件内容暂不可用', 'INVOICE_EXPORT_EMPTY')
    }
    const zipBuffer = buildStoredZip(entries)
    ctx.set('Content-Type', 'application/zip')
    ctx.set('Content-Disposition', 'attachment; filename="koi-invoices.zip"')
    ctx.body = zipBuffer
  })
}
