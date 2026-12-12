import type Router from '@koa/router'
import { asOptionalRecord, parseJsonObject } from '../../shared/request.js'
import { buildAttachmentCleanupReportLocal, runAttachmentRetentionCleanupLocal } from './retention.js'
import { buildAttachmentScannerStatusLocal } from './clamav.js'
import { buildAuditActionFilter, visibleAuditScope } from '../../shared/audit-scope.js'
import { mailboxScope } from '../../../../../server/utils/auth.js'
import { normalizeAdminAttachmentRescanPayload, runAdminAttachmentRescanLocal } from './rescan.js'
import { prisma } from '../../../../../server/utils/prisma.js'
import { requireAdmin } from '../../shared/session.js'
import { writeAuditLog } from '../../shared/audit.js'

export function registerAttachmentsAdmin(router: Router) {
  router.post('/api/admin/attachments/cleanup', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const dryRun = body.dryRun !== false
    const result = await runAttachmentRetentionCleanupLocal({ dryRun })

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: dryRun ? 'admin.attachments.cleanup.preview' : 'admin.attachments.cleanup',
      targetType: 'mailAttachment',
      metadata: result,
    })

    ctx.body = { result }
  })

  router.post('/api/admin/attachments/cleanup-report', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const dryRun = body.dryRun !== false
    const result = await runAttachmentRetentionCleanupLocal({ dryRun })
    const report = buildAttachmentCleanupReportLocal(result)

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: dryRun ? 'admin.attachments.cleanup.report.preview' : 'admin.attachments.cleanup.report',
      targetType: 'mailAttachment',
      metadata: report,
    })

    ctx.set('Content-Type', 'application/json; charset=utf-8')
    ctx.set('Content-Disposition', `attachment; filename="${report.filename}"`)
    ctx.body = JSON.stringify(report, null, 2)
  })

  router.get('/api/admin/attachments/summary', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const account = mailboxScope(admin)
    const downloads = { ...buildAuditActionFilter(null, 'attachment_downloads'), AND: [await visibleAuditScope(ctx)] }
    const [
      total,
      stored,
      pdf,
      infected,
      skipped,
      pending,
      failed,
      contentUnavailable,
      unscanned,
      bySource,
      byScanStatus,
      byScanVerdict,
      sizeAggregate,
      downloadCount,
      recentDownloads,
    ] = await Promise.all([
      prisma.mailAttachment.count({ where: { account } }),
      prisma.mailAttachment.count({ where: { account, OR: [{ content: { not: null } }, { contentPath: { not: null } }] } }),
      prisma.mailAttachment.count({ where: { account, contentType: 'application/pdf' } }),
      prisma.mailAttachment.count({ where: { account, scanStatus: 'infected' } }),
      prisma.mailAttachment.count({ where: { account, scanStatus: 'skipped' } }),
      prisma.mailAttachment.count({ where: { account, scanStatus: 'pending' } }),
      prisma.mailAttachment.count({ where: { account, scanVerdict: 'external_scan_failed' } }),
      prisma.mailAttachment.count({ where: { account, scanVerdict: 'content_unavailable' } }),
      prisma.mailAttachment.count({ where: { account, scannedAt: null } }),
      prisma.mailAttachment.groupBy({
        where: { account },
        by: ['source'],
        _count: { _all: true },
        _sum: { size: true },
      }),
      prisma.mailAttachment.groupBy({
        where: { account },
        by: ['scanStatus'],
        _count: { _all: true },
        _sum: { size: true },
      }),
      prisma.mailAttachment.groupBy({
        by: ['scanVerdict'],
        where: { account, scanVerdict: { not: null } },
        _count: { _all: true },
        _sum: { size: true },
      }),
      prisma.mailAttachment.aggregate({ where: { account }, _sum: { size: true } }),
      prisma.auditLog.count({ where: downloads }),
      prisma.auditLog.findMany({
        where: downloads,
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
    ])

    ctx.body = {
      summary: {
        total,
        stored,
        pdf,
        infected,
        skipped,
        pending,
        failed,
        contentUnavailable,
        unscanned,
        totalBytes: sizeAggregate._sum.size ?? 0,
        downloadCount,
      },
      scanner: await buildAttachmentScannerStatusLocal(),
      bySource: bySource.map((item) => ({
        source: item.source,
        count: item._count._all,
        bytes: item._sum.size ?? 0,
      })),
      byScanStatus: byScanStatus.map((item) => ({
        status: item.scanStatus,
        count: item._count._all,
        bytes: item._sum.size ?? 0,
      })),
      byScanVerdict: byScanVerdict.map((item) => ({
        verdict: item.scanVerdict,
        count: item._count._all,
        bytes: item._sum.size ?? 0,
      })),
      recentDownloads: recentDownloads.map((log) => ({
        id: log.id,
        action: log.action,
        actorEmail: log.actorEmail,
        accountId: log.accountId,
        status: log.status,
        errorSummary: log.errorSummary,
        createdAt: log.createdAt,
        metadata: parseJsonObject(log.metadataJson),
      })),
    }
  })

  router.post('/api/admin/attachments/rescan', async (ctx) => {
    const admin = await requireAdmin(ctx)
    const body = asOptionalRecord(ctx.request.body)
    const input = normalizeAdminAttachmentRescanPayload(body)
    const result = await runAdminAttachmentRescanLocal(input)

    await writeAuditLog(ctx, {
      actorType: 'user',
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin.attachments.rescan',
      targetType: 'mailAttachment',
      metadata: {
        ...input,
        scanned: result.scanned,
        failed: result.failed,
        skipped: result.skipped,
      },
    })

    ctx.body = { result }
  })
}
