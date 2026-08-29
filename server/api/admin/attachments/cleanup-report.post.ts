import { auditSuccess } from '../../../utils/audit'
import { runAttachmentRetentionCleanup, type AttachmentRetentionCleanupResult } from '../../../utils/attachment-retention'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const body = await readBody(event).catch(() => ({}))
  const dryRun = body?.dryRun !== false
  const result = await runAttachmentRetentionCleanup({ dryRun })
  const report = buildAttachmentCleanupReport(result)

  await auditSuccess(event, {
    actorType: 'user',
    actorId: admin.id,
    actorEmail: admin.email,
    action: dryRun ? 'admin.attachments.cleanup.report.preview' : 'admin.attachments.cleanup.report',
    targetType: 'mailAttachment',
    metadata: report,
  })

  setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
  setHeader(event, 'Content-Disposition', `attachment; filename="${report.filename}"`)
  return JSON.stringify(report, null, 2)
})

function buildAttachmentCleanupReport(result: AttachmentRetentionCleanupResult) {
  const generatedAt = new Date().toISOString()
  return {
    filename: `attachment-cleanup-${result.dryRun ? 'preview' : 'execution'}-${generatedAt.slice(0, 10)}.json`,
    generatedAt,
    dryRun: result.dryRun,
    summary: {
      orphanDraftAttachments: result.orphanDraftAttachments.count,
      oversizedIncomingContent: result.oversizedIncomingContent.count,
      totalBytesFreed: result.totalBytesFreed,
    },
    result,
  }
}
