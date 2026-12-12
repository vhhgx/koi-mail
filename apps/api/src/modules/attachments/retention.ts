import { getSystemSettings } from '../../../../../server/utils/system-settings.js'
import { runAttachmentRetentionCleanup } from '../../../../../server/utils/attachment-retention.js'

export async function runAttachmentRetentionCleanupLocal(options: { dryRun?: boolean }) {
  return runAttachmentRetentionCleanup({ ...options, settings: await getSystemSettings() })
}

export function buildAttachmentCleanupReportLocal(result: Awaited<ReturnType<typeof runAttachmentRetentionCleanupLocal>>) {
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
